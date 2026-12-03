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

const cspConnectSource = requireCheck(ALL_CHECKS, 'security-csp-connect-src');

function withCsp(policy: string, config: Partial<CheckoutConfig> = {}): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedCheckoutConfig(config, true) },
    }),
    documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', policy)]),
  });
}

describe('security-csp-connect-src', () => {
  it('passes when connect-src allows the Adyen origins for the environment', () => {
    const result = cspConnectSource.run(
      withCsp(
        "connect-src 'self' https://checkoutshopper-test.adyen.com https://checkoutanalytics-test.adyen.com"
      )
    );
    expect(result.severity).toBe('pass');
  });

  it('passes with the Adyen recommended connect-src wildcard', () => {
    expect(cspConnectSource.run(withCsp("default-src 'self'; connect-src *")).severity).toBe(
      'pass'
    );
  });

  it('warns and lists blocked origins when default-src is restrictive', () => {
    const result = cspConnectSource.run(withCsp("default-src 'self'"));
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (checkout API)');
    expect(result.detail).toContain(
      'https://checkoutanalytics-test.adyen.com (checkout analytics)'
    );
    expect(result.detail).not.toContain('translations');
  });

  it('gives a low-impact notice when only checkout analytics is blocked', () => {
    const result = cspConnectSource.run(
      withCsp("connect-src 'self' https://checkoutshopper-test.adyen.com")
    );
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.detail).toContain(
      'https://checkoutanalytics-test.adyen.com (checkout analytics)'
    );
    expect(result.detail).toContain('Payments still work');
  });

  it('warns when a path-restricted source allows only part of the Checkout API', () => {
    const result = cspConnectSource.run(
      withCsp(
        'connect-src https://checkoutshopper-test.adyen.com/checkoutshopper/v1/ https://checkoutanalytics-test.adyen.com'
      )
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (card BIN lookups)');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (payment status)');
    expect(result.detail).not.toContain('(checkout API)');
  });

  it('requires the regional analytics origin for regional live environments', () => {
    const result = cspConnectSource.run(
      withCsp('connect-src https://checkoutshopper-live-us.adyen.com', { environment: 'live-us' })
    );
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.detail).toContain('https://checkoutanalytics-live-us.adyen.com');
    expect(result.detail).not.toContain('checkoutshopper-live-us.adyen.com (checkout API)');
  });

  it('resolves environment names case-insensitively', () => {
    const result = cspConnectSource.run(withCsp("connect-src 'self'", { environment: 'LIVE-AU' }));
    expect(result.detail).toContain('https://checkoutshopper-live-au.adyen.com');
  });

  it('falls back to the default live endpoints for unknown environment names', () => {
    const result = cspConnectSource.run(
      withCsp("connect-src 'self'", { environment: 'production' })
    );
    expect(result.detail).toContain('https://checkoutshopper-live.adyen.com');
  });

  it('requires the CDN origin when a non-English locale loads CDN translations', () => {
    const result = cspConnectSource.run(
      withCsp(
        'connect-src https://checkoutshopper-test.adyen.com https://checkoutanalytics-test.adyen.com',
        { locale: 'nl-NL' }
      )
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.cdn.adyen.com (translations)');
  });

  it('uses the test environment from client key evidence when config has no environment', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': { clientKey: 'test_ABCDEFGHIJK' } },
        },
      }),
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "connect-src 'self'"),
      ]),
    });
    const result = cspConnectSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com');
  });

  it('skips when the environment cannot be determined', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "connect-src 'self'"),
      ]),
    });
    expect(cspConnectSource.run(payload)).toMatchObject({
      severity: 'skip',
      detail: 'The Adyen Web environment is unknown.',
    });
  });

  it('skips without a CSP or captured headers', () => {
    expect(cspConnectSource.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspConnectSource.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }))
        .severity
    ).toBe('skip');
  });
});
