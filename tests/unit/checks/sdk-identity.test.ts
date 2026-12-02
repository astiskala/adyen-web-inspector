import { describe, it, expect } from 'vitest';
import { SDK_IDENTITY_CHECKS } from '../../../src/background/checks/sdk-identity';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeAnalytics,
  makeRequest,
  makeCheckoutConfig,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../fixtures/makeScanPayload';
import { requireCheck } from './requireCheck';

const sdkDetected = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-detected');
const sdkFlavor = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-flavor');
const sdkImportMethod = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-import-method');
const sdkBundleType = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-bundle-type');
const sdkAnalytics = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-analytics');
const sdkMultiInit = requireCheck(SDK_IDENTITY_CHECKS, 'sdk-multi-init');
const ADVANCED_COMPONENTS_BUNDLE_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Components#add';
const SESSIONS_DROP_IN_BUNDLE_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods';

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
    expect(sdkDetected.run(payload).severity).toBe('fail');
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

  it('returns fail when no SDK or CDN script found', () => {
    const payload = makeScanPayload();
    const result = sdkDetected.run(payload);
    expect(result.severity).toBe('fail');
  });
});

describe('sdk-bundle-type', () => {
  it('returns skip when CDN script detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-sdk.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('skip');
  });

  it('returns skip when legacy CDN /checkoutshopper/sdk/ script detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/sdk/6.31.1/adyen.js',
          },
        ],
      }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('skip');
  });

  it('returns skip when no metadata and no analytics', () => {
    const payload = makeScanPayload();
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('skip');
  });

  it('returns notice for auto bundle and uses advanced-flow docs by default', () => {
    const payload = makeAdyenPayload({ bundleType: 'auto' });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.docsUrl).toBe(ADVANCED_COMPONENTS_BUNDLE_DOC);
  });

  it('returns pass for esm bundle', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata({ bundleType: 'esm' }),
      }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('pass');
  });

  it('skips when only analytics report eslegacy, which the auto bundle also uses', () => {
    const payload = makeScanPayload({
      analytics: makeAnalytics({ buildType: 'eslegacy' }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.detail).toContain('exposeLibraryMetadata');
  });

  it('reads the auto bundle from metadata even when analytics report eslegacy', () => {
    const payload = makeAdyenPayload(
      { bundleType: 'auto' },
      {},
      { analytics: makeAnalytics({ buildType: 'eslegacy' }) }
    );
    expect(sdkBundleType.run(payload).severity).toBe('notice');
  });

  it('returns a notice for a self-hosted UMD bundle, from metadata or analytics', () => {
    const fromMetadata = sdkBundleType.run(makeAdyenPayload({ bundleType: 'umd' }));
    const fromAnalytics = sdkBundleType.run(
      makeScanPayload({ analytics: makeAnalytics({ buildType: 'umd' }) })
    );
    expect(fromMetadata).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(fromMetadata.title).toContain('UMD');
    expect(fromAnalytics.severity).toBe('notice');
  });

  it('returns notice when analytics reports auto buildType and uses sessions docs', () => {
    const payload = makeScanPayload({
      analytics: makeAnalytics({
        buildType: 'auto',
        flavor: 'dropin',
        sessionId: 'session-id-123',
      }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.docsUrl).toBe(SESSIONS_DROP_IN_BUNDLE_DOC);
  });

  it('reports an unknown bundle type when metadata and analytics name none', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { version: '6.30.0' } }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.title).toContain('unknown');
  });

  it('prefers metadata bundleType over analytics buildType', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata({ bundleType: 'esm' }),
      }),
      analytics: makeAnalytics({ buildType: 'auto' }),
    });
    const result = sdkBundleType.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.title).toContain('esm');
  });
});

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
    expect(result.detail).toContain('Navigate to the page');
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

describe('sdk-import-method', () => {
  it('reports CDN when script host is *.cdn.adyen.com', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper.cdn.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sdkImportMethod.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('Import method: CDN.');
  });

  it('reports Adyen when script host is *.adyen.com (non-CDN)', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://checkoutshopper-live-apse.adyen.com/checkoutshopper/sdk/6.31.1/adyen.js',
          },
        ],
      }),
    });
    const result = sdkImportMethod.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('Import method: Adyen.');
  });

  it('prioritises CDN when both CDN and non-CDN Adyen script hosts are present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://checkoutshopper-live-apse.adyen.com/checkoutshopper/sdk/6.31.1/adyen.js',
          },
          { src: 'https://checkoutshopper.cdn.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sdkImportMethod.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('Import method: CDN.');
  });

  it('reports Unknown for merchant-hosted bundles even when SDK metadata is visible', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        scripts: [{ src: 'https://cdn.example.com/app.bundle.js' }],
      }),
    });
    const result = sdkImportMethod.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('Import method: Unknown.');
  });

  it('reports unknown import method when no script tags or SDK evidence are present', () => {
    const payload = makeScanPayload();
    const result = sdkImportMethod.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe('Import method: Unknown.');
  });

  it('reports unknown import method for a merchant bundle without SDK evidence', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ scripts: [{ src: 'https://cdn.example.com/app.bundle.js' }] }),
    });
    expect(sdkImportMethod.run(payload).title).toBe('Import method: Unknown.');
  });
});

describe('sdk-analytics', () => {
  it('returns pass when analytics is not explicitly disabled', () => {
    const payload = makeAdyenPayload();
    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.id).toBe('sdk-analytics');
  });

  it('skips when a partial captured config does not show the analytics setting', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }),
        },
      }),
    });
    expect(sdkAnalytics.run(payload).severity).toBe('skip');
  });

  it('returns pass when analytics.enabled is true', () => {
    const payload = makeAdyenPayload({}, { analyticsEnabled: true });
    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.id).toBe('sdk-analytics');
  });

  it('returns warn when analytics.enabled is false', () => {
    const payload = makeAdyenPayload({}, { analyticsEnabled: false });
    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('disabled');
    expect(result.detail).toContain('still sends initial setup data');
    expect(result.detail).toContain('log, and error events');
    expect(result.remediation).toContain('does not stop the initial setup');
  });

  it('returns skip when SDK is not loaded', () => {
    const payload = makeScanPayload();
    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('skip');
  });

  it('returns skip when SDK is loaded but checkout is not mounted', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
      }),
    });
    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('skip');
  });
});

describe('sdk-multi-init', () => {
  it('prefers one live checkout over lifetime initialisations from previous SPA routes', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInitCount: 3, componentMountCount: 1 }),
    });
    expect(sdkMultiInit.run(payload)).toMatchObject({
      severity: 'pass',
      title: 'One mounted checkout instance detected.',
    });
  });

  it('warns for live distinct instances even when the lifetime capture missed initialisations', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInitCount: 1, componentMountCount: 2 }),
    });
    const result = sdkMultiInit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('currently mounted');
  });

  it.each([{ checkoutInitCount: 0 }, { checkoutInitCount: 2, componentMountCount: 0 }])(
    'skips a known zero count',
    (counts) => {
      const payload = makeScanPayload({ page: makeCheckoutPage(counts) });
      expect(sdkMultiInit.run(payload).severity).toBe('skip');
    }
  );

  it('skips when init count is missing', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage(), // checkoutInitCount is omitted
    });
    const result = sdkMultiInit.run(payload);
    expect(result.severity).toBe('skip');
  });

  it('passes when initialised once', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInitCount: 1 }),
    });
    const result = sdkMultiInit.run(payload);
    expect(result.severity).toBe('pass');
  });

  it('warns when initialised multiple times', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInitCount: 2 }),
    });
    const result = sdkMultiInit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('(count: 2)');
    expect(result.title).toContain("during this page's life");
    expect(result.detail).toContain('SPA navigation');
  });
});

describe('component configuration fallback', () => {
  it('sdk-analytics detects disabled analytics from component configuration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        observedConfig: {
          component: makeCheckoutConfig({ analyticsEnabled: false }),
        },
      }),
    });
    expect(sdkAnalytics.run(payload).severity).toBe('warn');
  });

  it('sdk-multi-init uses componentMountCount when checkoutInitCount is absent', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        componentMountCount: 2,
      }),
    });
    const result = sdkMultiInit.run(payload);
    expect(result.severity).toBe('warn');
  });

  it('sdk-multi-init passes with componentMountCount of 1', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        componentMountCount: 1,
      }),
    });
    expect(sdkMultiInit.run(payload).severity).toBe('pass');
  });
});

describe('sdk-analytics inferred values', () => {
  it('skips when analytics is only disabled in page JSON', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        hasDropinDOM: true,
        observedConfig: {
          inferred: { 'page-json': { analyticsEnabled: false } },
        },
      }),
    });

    const result = sdkAnalytics.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.detail).toMatch(/inferred/i);
  });
});
