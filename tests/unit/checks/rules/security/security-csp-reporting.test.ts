import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspReporting = requireCheck(ALL_CHECKS, 'security-csp-reporting');

describe('security-csp-reporting', () => {
  it('passes when report-to and Reporting-Endpoints are configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
        makeHeader('reporting-endpoints', 'csp-endpoint="https://example.com/csp-reports"'),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('pass');
  });

  it('warns when report-to is set but Reporting-Endpoints is missing', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('warn');
  });

  it('returns info when report-uri is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self'; report-uri https://reporting.example.com/csp"
        ),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('info');
  });

  it('returns info when CSP present but no reporting configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('info');
  });

  it('returns info when no CSP (check skipped)', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspReporting.run(payload).severity).toBe('info');
  });
});
