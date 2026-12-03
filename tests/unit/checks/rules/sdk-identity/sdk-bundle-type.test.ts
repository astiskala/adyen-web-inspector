import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeAnalytics,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkBundleType = requireCheck(ALL_CHECKS, 'sdk-bundle-type');

const ADVANCED_COMPONENTS_BUNDLE_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Components#add';

const SESSIONS_DROP_IN_BUNDLE_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods';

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

  it('skips, and does not pass, when metadata and analytics name no bundle type', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { version: '6.30.0' } }),
    });
    expect(sdkBundleType.run(payload)).toMatchObject({
      severity: 'skip',
      detail: 'Neither AdyenWebMetadata nor checkout analytics name a bundle type.',
    });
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
