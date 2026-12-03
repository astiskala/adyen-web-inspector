import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkMultiInit = requireCheck(ALL_CHECKS, 'sdk-multi-init');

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
    expect(result.title).toBe('2 distinct checkout instances are currently mounted.');
    expect(result.detail).toContain('conversion rate');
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
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.title).toBe("AdyenCheckout initialized 2 times during this page's life.");
    expect(result.detail).toContain('SPA navigation');
  });

  describe('component configuration fallback', () => {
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
});
