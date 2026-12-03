import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkAnalytics = requireCheck(ALL_CHECKS, 'sdk-analytics');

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
});
