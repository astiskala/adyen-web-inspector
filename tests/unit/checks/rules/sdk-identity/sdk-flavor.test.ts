import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeAnalytics,
  makeRequest,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkFlavor = requireCheck(ALL_CHECKS, 'sdk-flavor');

describe('sdk-flavor', () => {
  it('reports Drop-in from analytics flavor data', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        analytics: makeAnalytics({ flavor: 'dropin' }),
      }
    );
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Drop-in');
    expect(result.detail).toContain('analytics');
  });

  it('reports Components from analytics flavor data', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        analytics: makeAnalytics({ flavor: 'components' }),
      }
    );
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Components');
    expect(result.detail).toContain('analytics');
  });

  it('reports Custom from analytics flavor data', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        analytics: makeAnalytics({ flavor: 'custom' }),
      }
    );
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Custom');
  });

  it('reports Drop-in when dropin script src is detected (no analytics)', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [{ src: 'https://checkoutshopper-test.adyen.com/dropin/v5/adyen.js' }],
      }),
    });
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Drop-in');
  });

  it('reports Components when checkout config is present (no dropin script, no analytics)', () => {
    const payload = makeAdyenPayload();
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Components');
  });

  it('reports Drop-in when hasDropinDOM is true (NPM integration without analytics)', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        observedConfig: { captured: makeCapturedCheckoutConfig() },
        hasDropinDOM: true,
      }),
    });
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Drop-in');
    expect(result.detail).toContain('DOM');
  });

  it('reports unobserved checkout activity when SDK metadata is present alone', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
      }),
    });
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('No active Adyen Web checkout was identified on this page.');
    expect(result.detail).toContain('Go to the page where checkout is rendered');
  });

  it('reports unobserved checkout activity when only an SDK script is loaded', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('No active Adyen Web checkout was identified on this page.');
  });

  it('does not report unobserved activity when SDK loaded with Adyen iframes but no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        iframes: [{ name: 'adyen-card', src: 'https://checkoutshopper-test.adyen.com/card.html' }],
      }),
    });
    const result = sdkFlavor.run(payload);
    // Activity is visible, but there is no signal identifying the integration flavor.
    expect(result.title).not.toContain('No active Adyen Web checkout was identified');
  });

  it('does not report unobserved activity when SDK loaded with API calls but no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
      }),
      capturedRequests: [
        makeRequest('https://checkout-test.adyen.com/v71/sessions', { type: 'other' }),
      ],
    });
    const result = sdkFlavor.run(payload);
    expect(result.title).not.toContain('No active Adyen Web checkout was identified');
  });

  it('reports Unknown when no SDK, no dropin, no config, and no analytics', () => {
    const payload = makeScanPayload();
    const result = sdkFlavor.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Unknown');
  });

  it('prefers analytics data over heuristic fallback', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_ABC', environment: 'test' }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'dropin' }),
    });
    const result = sdkFlavor.run(payload);
    expect(result.title).toContain('Drop-in');
    expect(result.detail).toContain('analytics');
  });
});
