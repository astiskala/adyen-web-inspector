import { describe, expect, it } from 'vitest';
import { resolveCheckoutLocale } from '../../../src/shared/checkout-locale';

describe('resolveCheckoutLocale', () => {
  it.each([
    ['EN_us', [], 'en-US', 'exact'],
    ['ar', [], 'ar', 'exact'],
    ['fr-CH', [], 'fr-FR', 'language'],
    ['en-GB', ['en_GB'], 'en-GB', 'exact'],
    ['xy', ['XY'], 'xy', 'exact'],
    ['pt', [], 'pt-BR', 'language'],
    ['pt', ['pt-AA'], 'pt-AA', 'language'],
    ['zz-ZZ', [], 'en-US', 'default'],
    ['', [], 'en-US', 'default'],
    ['x', [], 'en-US', 'default'],
    ['en-US-extra', [], 'en-US', 'default'],
    // Like Adyen Web, malformed custom keys keep their first two characters.
    ['-ab', ['-ab', 'longlocale', 'x'], '-a', 'language'],
    ['a-b', ['a-b'], 'a-', 'language'],
  ] as const)('resolves %s', (requested, custom, locale, match) => {
    expect(resolveCheckoutLocale(requested, custom)).toEqual({ locale, match });
  });
});
