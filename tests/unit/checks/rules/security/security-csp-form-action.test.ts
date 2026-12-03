import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { ScanPayload } from '../../../../../src/shared/types';
import {
  makeScanPayload,
  makeHeader,
  makeCheckoutPage,
  makeCapturedCheckoutConfig,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspFormAction = requireCheck(ALL_CHECKS, 'security-csp-form-action');

function withCsp(policy: string): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedCheckoutConfig({}, true) },
    }),
    documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', policy)]),
  });
}

describe('security-csp-form-action', () => {
  it('passes when form-action is not set, even with a restrictive default-src', () => {
    const result = cspFormAction.run(withCsp("default-src 'self'"));
    expect(result).toMatchObject({ severity: 'pass', title: 'CSP does not restrict form-action.' });
  });

  it.each(['form-action *', 'form-action https:', "form-action 'self' https:"])(
    'passes when %s allows HTTPS destinations',
    (policy) => {
      expect(cspFormAction.run(withCsp(policy)).title).toBe(
        'CSP form-action allows 3D Secure and redirect form submissions.'
      );
    }
  );

  it('warns when form-action restricts destinations', () => {
    const result = cspFormAction.run(withCsp("form-action 'self'"));
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('does not fall back to default-src');
  });

  it('warns when any enforced policy restricts form-action', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'form-action *'),
        makeHeader('content-security-policy', "form-action 'self'"),
      ]),
    });
    expect(cspFormAction.run(payload).severity).toBe('warn');
  });

  it('skips without a CSP or captured headers', () => {
    expect(cspFormAction.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspFormAction.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS })).severity
    ).toBe('skip');
  });
});
