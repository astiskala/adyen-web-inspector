import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkImportMethod = requireCheck(ALL_CHECKS, 'sdk-import-method');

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
