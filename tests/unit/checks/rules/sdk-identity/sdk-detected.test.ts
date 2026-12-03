import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAnalytics,
  makeCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkDetected = requireCheck(ALL_CHECKS, 'sdk-detected');

describe('sdk-detected', () => {
  it.each([
    { captured: makeCapturedConfig({ clientKey: 'test_X' }) },
    { component: makeCheckoutConfig({ clientKey: 'test_X' }) },
  ])('detects a metadata-free npm checkout from captured or mounted options', (observedConfig) => {
    const payload = makeScanPayload({ page: makeCheckoutPage({ observedConfig }) });
    expect(sdkDetected.run(payload).severity).toBe('info');
  });

  it('detects SDK fields from checkout analytics without metadata', () => {
    const payload = makeScanPayload({ analytics: makeAnalytics({ version: '6.40.1' }) });
    expect(sdkDetected.run(payload).severity).toBe('info');
  });

  it('does not treat inferred options or checkout-shaped static markup as SDK presence', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        observedConfig: {
          inferred: { 'page-json': { clientKey: 'test_X' }, 'adyen-request': { locale: 'en-US' } },
        },
      }),
    });
    expect(sdkDetected.run(payload).severity).toBe('notice');
  });

  it('returns info when AdyenWebMetadata is present', () => {
    const payload = makeAdyenPayload();
    const result = sdkDetected.run(payload);
    expect(result.severity).toBe('info');
  });

  it('returns info when CDN script src contains checkoutshopper-', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sdkDetected.run(payload);
    expect(result.severity).toBe('info');
  });

  it('detects the documented CDN script path without exposed metadata', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [{ src: 'https://checkoutshopper-test.cdn.adyen.com/sdk/6.31.0/adyen.js' }],
      }),
    });
    expect(sdkDetected.run(payload).severity).toBe('info');
  });

  it('asks for manual verification when no SDK or CDN script is found', () => {
    const payload = makeScanPayload();
    const result = sdkDetected.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
  });
});
