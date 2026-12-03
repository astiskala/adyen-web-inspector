import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const authCountryCode = requireCheck(ALL_CHECKS, 'auth-country-code');

describe('auth-country-code', () => {
  it('passes when country code is set', () => {
    const payload = makeAdyenPayload({}, { countryCode: 'NL' });
    const result = authCountryCode.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.title).toBe('countryCode is set correctly.');
  });

  it('fails when country code is missing from verified config', () => {
    const payload = makeAdyenPayload({}, { countryCode: undefined });
    expect(authCountryCode.run(payload).severity).toBe('fail');
  });

  it('does not fail when country code is missing from partial config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }),
        },
      }),
    });
    expect(authCountryCode.run(payload).severity).toBe('notice');
  });

  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(authCountryCode.run(payload).severity).toBe('skip');
  });

  it('skips when country code is missing and only inferred config is present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ countryCode: undefined }) },
        },
      }),
    });
    expect(authCountryCode.run(payload).severity).toBe('skip');
  });

  it('does not claim that an inferred country code was verified in checkout config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': { countryCode: 'IN' } },
        },
      }),
    });
    expect(authCountryCode.run(payload).severity).toBe('notice');
  });

  it('returns notice when country code is found only in inferred config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ countryCode: 'IN' }) },
        },
      }),
    });
    expect(authCountryCode.run(payload).severity).toBe('notice');
  });

  describe('component configuration fallback', () => {
    it('auth-country-code resolves from component configuration', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            component: makeCheckoutConfig({ countryCode: 'NL' }),
          },
        }),
      });
      expect(authCountryCode.run(payload).severity).toBe('pass');
    });
  });

  describe('auth-country-code edge cases', () => {
    it('asks for manual review, not a warning, when a Sessions client config lacks countryCode', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            captured: makeCapturedCheckoutConfig(
              { countryCode: undefined, hasSession: true },
              true
            ),
          },
        }),
      });

      const result = authCountryCode.run(payload);
      expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
      expect(result.detail).toContain('/sessions request');
    });

    it('says a countryCode seen only in page JSON came from JSON the page parsed', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            captured: makeCapturedConfig({ clientKey: 'test_K' }),
            inferred: { 'page-json': { countryCode: 'NL' } },
          },
        }),
      });

      const result = authCountryCode.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('in JSON the page parsed');
    });
  });
});
