import { resolveCheckoutLocale } from '../../../shared/checkout-locale.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import type { ScanPayload } from '../../../shared/types.js';
import { meetsMinimumVersion } from '../../../shared/version-utilities.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck, type CheckContext, type CheckOutcome } from '../../define-check.js';
import { inferredFrom } from './shared.js';

const UNVERIFIED_TITLE = 'locale presence cannot be verified.';
const UNVERIFIED_REMEDIATION =
  'Confirm that locale is set in your AdyenCheckout configuration or, in the Sessions flow, that your /sessions request sets shopperLocale.';
const DOCS_URL = 'https://docs.adyen.com/online-payments/build-your-integration/';
/**
From this version, Adyen Web formats amounts and dates for the requested locale, whatever translation it falls back to.
*/
const FORMATS_REQUESTED_LOCALE_SINCE = '6.47.0';

const OUTCOMES = {
  pass: true,
  notice: ['low', 'manual'],
  warn: { impact: 'medium', certainty: 'confirmed' },
  skip: true,
} as const;
type Context = CheckContext<typeof OUTCOMES>;

/**
How Adyen Web resolves a locale that checkout configuration sets: an exact translation, the
closest one in the same language, or en-US.
*/
function reportConfiguredLocale(
  locale: string,
  payload: ScanPayload,
  { pass, notice, warn }: Pick<Context, 'pass' | 'notice' | 'warn'>
): CheckOutcome {
  const translations = readCheckoutField(payload, 'customTranslationLocales', {
    includeInferred: false,
  });
  const resolved = resolveCheckoutLocale(
    locale,
    translations.state === 'present' ? translations.value : []
  );
  if (resolved.match === 'exact') return pass('locale is set to a supported locale.');
  const isFormattingKept =
    meetsMinimumVersion(payload.versionInfo.detected, FORMATS_REQUESTED_LOCALE_SINCE) === 'met';
  if (isFormattingKept && resolved.match === 'language') {
    return pass(
      `locale "${locale}" uses the ${resolved.locale} translations.`,
      `From v${FORMATS_REQUESTED_LOCALE_SINCE}, Adyen Web takes text from the closest translation and formats amounts and dates for the requested locale.`
    );
  }
  if (resolved.match === 'language') {
    return notice({
      title: `locale "${locale}" falls back to "${resolved.locale}".`,
      detail: `Before v${FORMATS_REQUESTED_LOCALE_SINCE}, Adyen Web uses the requested language, but formats amounts and dates for ${resolved.locale}.`,
      remediation: `Update Adyen Web to v${FORMATS_REQUESTED_LOCALE_SINCE} or later, which formats amounts and dates for the requested locale. Otherwise use a supported locale for the intended market, or add custom translations keyed by that locale.`,
      docsUrl: DOCS_URL,
      impact: 'low',
    });
  }
  return warn({
    title: `locale "${locale}" falls back to en-US.`,
    detail: isFormattingKept
      ? 'No supported translation locale shares the requested language, so Adyen Web shows checkout text in en-US.'
      : 'No supported translation locale shares the requested language. Adyen Web falls back to en-US for language, amounts, and dates.',
    remediation:
      'Update the locale property in your AdyenCheckout configuration to a locale included in the Adyen Web translations list, or add custom translations for this locale.',
    docsUrl:
      'https://github.com/Adyen/adyen-web/tree/522975889a4287fe9c81cc138fcf3457e6bd5a6e/packages/server/translations',
  });
}

export const authLocale = defineCheck({
  id: 'auth-locale',
  category: 'auth',
  description: [
    'Checks the observed `locale` against built-in and configured custom translations. An exact match passes. A same-language fallback gives a low-impact notice before v6.47.0, where regional formatting follows the fallback, and passes from v6.47.0, which keeps the requested formatting. Fallback to `en-US` or a verified missing field outside Sessions warns. Inferred values, incomplete config, and a missing Sessions locale need manual review; no config evidence skips.',
  ],
  outcomes: OUTCOMES,
  run: (payload, context) => {
    const { attributes, unverified, warn, notice } = context;
    const evidence = readCheckoutField(payload, 'locale');
    if (evidence.state === 'present') {
      const locale = evidence.value;
      if (evidence.source === 'inferred') {
        return notice({
          title: UNVERIFIED_TITLE,
          detail: `locale "${locale}" was observed ${inferredFrom(evidence.signal)}, but its presence in checkout configuration cannot be verified.`,
          remediation: UNVERIFIED_REMEDIATION,
          docsUrl: DOCS_URL,
          impact: 'manual',
        });
      }
      return reportConfiguredLocale(locale, payload, context);
    }

    if (evidence.state === 'unobserved' && evidence.reason === 'no-config') {
      return unverified('Locale check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (evidence.state === 'unobserved') {
      return notice({
        title: UNVERIFIED_TITLE,
        detail:
          'Only partial checkout configuration was observed; locale absence cannot be verified.',
        remediation: UNVERIFIED_REMEDIATION,
        docsUrl: DOCS_URL,
        impact: 'manual',
      });
    }
    return attributes.flow.value === 'sessions'
      ? notice({
          title:
            'locale is not set in the checkout configuration; confirm the session sets shopperLocale.',
          detail:
            'In the Sessions flow, Adyen Web uses the shopperLocale of the /sessions request when locale is not set, and en-US when neither is. The Inspector cannot see that server-side request.',
          remediation:
            "Confirm that your /sessions request includes the shopper's shopperLocale, or set locale in your AdyenCheckout configuration.",
          docsUrl: DOCS_URL,
          impact: 'manual',
        })
      : warn({
          title: 'locale is not set, so Adyen Web uses en-US.',
          detail:
            'Without locale, Adyen Web shows checkout in en-US and formats amounts and dates for en-US, whatever the shopper or browser language.',
          remediation:
            'Set the locale property in your AdyenCheckout configuration to an IETF language tag (such as en-US or nl-NL) that is supported by Adyen Web.',
          docsUrl: DOCS_URL,
        });
  },
});
