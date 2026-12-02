import { describe, expect, it } from 'vitest';
import { detectSdkPresence, hasAdyenScriptHint } from '../../../src/shared/sdk-presence';
import {
  makeAdyenMetadata,
  makeCheckoutPage,
  makeScanPayload,
  makeAnalytics,
} from '../../fixtures/makeScanPayload';

const CDN_SCRIPT = 'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js';

describe('detectSdkPresence', () => {
  it('prefers Adyen Web metadata, then an Adyen-hosted checkout script', () => {
    const withMetadata = makeCheckoutPage({
      adyenMetadata: makeAdyenMetadata(),
      scripts: [{ src: CDN_SCRIPT }],
    });
    expect(detectSdkPresence(makeScanPayload({ page: withMetadata }), true)).toEqual({
      detected: true,
      source: 'metadata',
    });
    const withScript = makeScanPayload({
      page: makeCheckoutPage({ scripts: [{ src: CDN_SCRIPT }] }),
    });
    expect(detectSdkPresence(withScript, true)).toEqual({
      detected: true,
      source: 'adyen-script',
    });
  });

  it('does not treat merchant-hosted bundles as presence', () => {
    const page = makeCheckoutPage({
      scripts: [{ src: 'https://merchant.example/adyen-checkout.js' }],
    });

    expect(detectSdkPresence(makeScanPayload({ page }), false)).toEqual({
      detected: false,
      source: 'none',
    });
    expect(hasAdyenScriptHint(page)).toBe(true);
  });

  it('uses direct checkout configuration before checkout analytics SDK fields', () => {
    const payload = makeScanPayload({ analytics: makeAnalytics({ version: '6.40.1' }) });
    expect(detectSdkPresence(payload, true)).toEqual({ detected: true, source: 'checkout-config' });
    expect(detectSdkPresence(payload, false)).toEqual({ detected: true, source: 'analytics' });
    const eventsOnly = makeScanPayload({
      analytics: { sdk: {}, rendered: [], paymentMethods: ['scheme'] },
    });
    expect(detectSdkPresence(eventsOnly, false)).toEqual({ detected: false, source: 'none' });
  });

  it('reports no hint when no script mentions Adyen', () => {
    expect(
      hasAdyenScriptHint(makeCheckoutPage({ scripts: [{ src: 'https://cdn.example/app.js' }] }))
    ).toBe(false);
  });
});
