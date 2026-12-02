/**
Locale resolution matching Adyen Web v6's Language module, including custom translations.
*/

import { ADYEN_WEB_TRANSLATION_LOCALES } from './constants.js';

function hasValidLength(locale: string): boolean {
  return locale.length >= 2 && locale.length <= 5;
}

function formatLocale(locale: string): string | null {
  // Adyen Web replaces only the first underscore.
  const [language = '', country = ''] = locale.replace('_', '-').split('-');
  if (language === '' || country === '') return null;
  const formatted = `${language.toLowerCase()}-${country.toUpperCase()}`;
  return formatted.length === 5 ? formatted : null;
}

function formatCustomLocale(locale: string): string {
  return formatLocale(locale) ?? locale.toLowerCase().slice(0, 2);
}

function byLocale(a: string, b: string): number {
  return a.localeCompare(b);
}

/**
Resolves the locale used for translations, amount formatting, and date formatting.
*/
export function resolveCheckoutLocale(
  requested: string,
  customLocales: readonly string[]
): { readonly locale: string; readonly match: 'exact' | 'language' | 'default' } {
  if (!hasValidLength(requested)) return { locale: 'en-US', match: 'default' };
  const supported = [
    ...new Set([
      ...ADYEN_WEB_TRANSLATION_LOCALES,
      ...customLocales.filter(hasValidLength).map(formatCustomLocale),
    ]),
  ].toSorted(byLocale);
  const normalized = formatLocale(requested) ?? requested.toLowerCase();
  if (supported.includes(normalized)) return { locale: normalized, match: 'exact' };
  const language = normalized.toLowerCase().slice(0, 2);
  const fallback = supported.find((locale) => locale.toLowerCase().slice(0, 2) === language);
  return fallback === undefined
    ? { locale: 'en-US', match: 'default' }
    : { locale: fallback, match: 'language' };
}
