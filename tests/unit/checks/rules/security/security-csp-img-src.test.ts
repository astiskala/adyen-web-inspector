import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { CheckoutConfig, ScanPayload } from '../../../../../src/shared/types';
import {
  makeScanPayload,
  makeHeader,
  makeCheckoutPage,
  makeCapturedCheckoutConfig,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspImgSource = requireCheck(ALL_CHECKS, 'security-csp-img-src');

function withCsp(policy: string, config: Partial<CheckoutConfig> = {}): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedCheckoutConfig(config, true) },
    }),
    documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', policy)]),
  });
}

describe('security-csp-img-src', () => {
  it('passes when img-src allows the Adyen CDN', () => {
    expect(
      cspImgSource.run(withCsp("img-src 'self' https://checkoutshopper-test.cdn.adyen.com"))
        .severity
    ).toBe('pass');
  });

  it('passes when img-src is not restricted by the policy', () => {
    expect(cspImgSource.run(withCsp("script-src 'self'")).severity).toBe('pass');
  });

  it('warns with low impact when default-src blocks Adyen logos', () => {
    const result = cspImgSource.run(withCsp("default-src 'self'", { environment: 'live-apse' }));
    expect(result).toMatchObject({ severity: 'warn', impact: 'low' });
    expect(result.detail).toContain('https://checkoutshopper-live-apse.cdn.adyen.com (logos)');
  });

  it('skips when the environment, CSP, or headers are unavailable', () => {
    const noEnvironment = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "img-src 'self'"),
      ]),
    });
    expect(cspImgSource.run(noEnvironment).severity).toBe('skip');
    expect(cspImgSource.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspImgSource.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS })).severity
    ).toBe('skip');
  });
});
