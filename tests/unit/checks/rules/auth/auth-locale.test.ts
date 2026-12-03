import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
  makeVersionInfo,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const authLocale = requireCheck(ALL_CHECKS, 'auth-locale');

describe('auth-locale', () => {
  it('passes when locale is set to a supported translation locale', () => {
    const payload = makeAdyenPayload({}, { locale: 'en-US' });
    const result = authLocale.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.title).toBe('locale is set to a supported locale.');
  });

  it('passes when locale is set to a language-only supported locale', () => {
    const payload = makeAdyenPayload({}, { locale: 'ar' });
    expect(authLocale.run(payload).severity).toBe('pass');
  });

  it('notices same-language fallback in Adyen Web translations', () => {
    const payload = makeAdyenPayload({}, { locale: 'en-GB' });
    const result = authLocale.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toContain('en-US');
  });

  it('warns when locale is missing from verified config', () => {
    const payload = makeAdyenPayload({}, { locale: undefined });
    expect(authLocale.run(payload).severity).toBe('warn');
  });

  it('does not warn when locale is missing from partial config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }),
        },
      }),
    });
    expect(authLocale.run(payload).severity).toBe('notice');
  });

  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(authLocale.run(payload).severity).toBe('skip');
  });

  it('skips when locale is missing and only inferred config is present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ locale: undefined }) },
        },
      }),
    });
    expect(authLocale.run(payload).severity).toBe('skip');
  });

  it('returns notice when locale is set only in inferred config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ locale: 'en-US' }) },
        },
      }),
    });
    expect(authLocale.run(payload).severity).toBe('notice');
  });

  it('falls back to a component locale when captured locale is empty', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ locale: '' }),
          component: { locale: 'nl-NL' },
        },
      }),
    });
    expect(authLocale.run(payload).severity).toBe('pass');
  });

  describe('component configuration fallback', () => {
    it('auth-locale resolves from component configuration', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { component: makeCheckoutConfig({ locale: 'nl-NL' }) },
        }),
      });
      expect(authLocale.run(payload).severity).toBe('pass');
    });
  });

  describe('auth-locale without locale', () => {
    it('warns that Adyen Web falls back to en-US', () => {
      const result = authLocale.run(makeAdyenPayload({}, { locale: undefined }));
      expect(result).toMatchObject({
        severity: 'warn',
        title: 'locale is not set, so Adyen Web uses en-US.',
      });
    });

    it('asks for manual review in the Sessions flow, where the session can set shopperLocale', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            captured: makeCapturedCheckoutConfig({ locale: undefined, hasSession: true }, true),
          },
        }),
      });
      const result = authLocale.run(payload);
      expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
      expect(result.detail).toContain('shopperLocale');
    });
  });

  describe('SDK locale resolution', () => {
    it.each(['EN_us', 'fr_fr', 'AR'])('passes normalized locale %s', (locale) => {
      expect(authLocale.run(makeAdyenPayload({}, { locale })).severity).toBe('pass');
    });

    it.each([
      ['fr-CH', 'fr-FR'],
      ['de-AT', 'de-DE'],
      ['en-GB', 'en-US'],
    ])('reports %s fallback to %s', (locale, fallback) => {
      const result = authLocale.run(makeAdyenPayload({}, { locale }));
      expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
      expect(result.detail).toContain(fallback);
      expect(result.detail).toContain('amounts and dates');
    });

    describe('from v6.47.0, which formats for the requested locale', () => {
      const versionInfo = makeVersionInfo({ detected: '6.47.0' });

      it('passes a same-language fallback', () => {
        const result = authLocale.run(makeAdyenPayload({}, { locale: 'en-GB' }, { versionInfo }));
        expect(result.severity).toBe('pass');
        expect(result.title).toBe('locale "en-GB" uses the en-US translations.');
      });

      it('warns about en-US text only', () => {
        const result = authLocale.run(makeAdyenPayload({}, { locale: 'xx-XX' }, { versionInfo }));
        expect(result.severity).toBe('warn');
        expect(result.detail).not.toContain('amounts');
      });
    });

    it('keeps the notice when the version is unknown', () => {
      const versionInfo = makeVersionInfo({ detected: null });
      const result = authLocale.run(makeAdyenPayload({}, { locale: 'en-GB' }, { versionInfo }));
      expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
      expect(result.detail).toContain('Before v6.47.0');
    });

    it('passes a custom locale after normalization', () => {
      const payload = makeAdyenPayload(
        {},
        { locale: 'en-GB', customTranslationLocales: ['en_GB'] }
      );
      expect(authLocale.run(payload).severity).toBe('pass');
    });

    it('does not trust inferred translation keys', () => {
      const page = makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ locale: 'en-GB' }),
          inferred: { 'page-json': { customTranslationLocales: ['en-GB'] } },
        },
      });
      const result = authLocale.run(makeScanPayload({ page }));
      expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    });

    it.each(['xx-XX', 'en-US-extra'])('warns when %s defaults to en-US', (locale) => {
      const result = authLocale.run(makeAdyenPayload({}, { locale }));
      expect(result.severity).toBe('warn');
      expect(result.title).toContain('falls back to en-US');
    });
  });
});
