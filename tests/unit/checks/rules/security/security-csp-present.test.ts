import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeCheckoutPage,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspPresent = requireCheck(ALL_CHECKS, 'security-csp-present');

const cspScriptSource = requireCheck(ALL_CHECKS, 'security-csp-script-src');

const cspFrameAncestors = requireCheck(ALL_CHECKS, 'security-csp-frame-ancestors');

const cspReporting = requireCheck(ALL_CHECKS, 'security-csp-reporting');

describe('security-csp-present', () => {
  it('passes when CSP header is present', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self'; script-src 'self' https://checkoutshopper-test.adyen.com"
        ),
      ]),
    });
    expect(cspPresent.run(payload).severity).toBe('pass');
  });

  it('passes a policy set only in a meta tag, naming what a meta tag cannot set', () => {
    const result = cspPresent.run(
      makeScanPayload({ page: makeCheckoutPage({ metaCsp: ["script-src 'self'"] }) })
    );
    expect(result.severity).toBe('pass');
    expect(result.title).toBe('Content-Security-Policy is set in a meta tag.');
    expect(result.detail).toContain('frame-ancestors');
  });

  it('warns when no CSP header', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    const result = cspPresent.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('Adyen recommends one');
    expect(result.detail).toContain('PCI DSS requirement 6.4.3');
    expect(result.remediation).toContain('Add a Content-Security-Policy header');
  });

  it('names report-only CSP without counting it as enforcement or configured reporting', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('Content-Security-Policy-Report-Only', "default-src 'none'; report-to csp"),
        makeHeader('Reporting-Endpoints', 'csp="https://example.com/reports"'),
      ]),
    });
    const presence = cspPresent.run(payload);
    expect(presence.severity).toBe('warn');
    expect(presence.title).toBe('Content-Security-Policy is not enforced (report-only).');
    expect(presence.detail).toContain('does not block');
    expect(presence.remediation).toContain('Set an enforced Content-Security-Policy header');
    const reporting = cspReporting.run(payload);
    expect(reporting.severity).toBe('info');
    expect(reporting.title).toBe(presence.title);
    expect(reporting.detail).toBe(presence.detail);
    expect(cspScriptSource.run(payload).severity).toBe('skip');
    expect(cspFrameAncestors.run(payload).severity).toBe('notice');
  });

  it('skips CSP checks when response headers could not be captured', () => {
    const payload = makeScanPayload({
      documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
    });
    expect(cspPresent.run(payload).severity).toBe('skip');
    expect(cspScriptSource.run(payload).severity).toBe('skip');
    expect(cspFrameAncestors.run(payload).severity).toBe('skip');
    expect(cspReporting.run(payload).severity).toBe('skip');
  });
});
