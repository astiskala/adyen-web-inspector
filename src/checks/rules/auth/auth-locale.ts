import { resolveCheckoutLocale } from '../../../shared/checkout-locale.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { inferredFrom } from './shared.js';

const UNVERIFIED_TITLE = 'locale presence cannot be verified.';
const UNVERIFIED_REMEDIATION =
  'Confirm that locale is set in your AdyenCheckout configuration or, in the Sessions flow, that your /sessions request sets shopperLocale.';
const DOCS_URL = 'https://docs.adyen.com/online-payments/build-your-integration/';

export const authLocale = defineCheck({
  id: 'auth-locale',
  category: 'auth',
  description: [
    'Checks the observed `locale` against built-in and configured custom translations. An exact match passes. A same-language fallback gives a low-impact notice because regional formatting can change. Fallback to `en-US` or a verified missing field outside Sessions warns. Inferred values, incomplete config, and a missing Sessions locale need manual review; no config evidence skips.',
  ],
  outcomes: { pass: true, notice: ['low', 'manual'], warn: 'medium', skip: true },
  run: (payload, { attributes, pass, skip, warn, notice }) => {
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
      const translations = readCheckoutField(payload, 'customTranslationLocales', {
        includeInferred: false,
      });
      const resolved = resolveCheckoutLocale(
        locale,
        translations.state === 'present' ? translations.value : []
      );
      if (resolved.match === 'exact') return pass('locale is set to a supported locale.');
      if (resolved.match === 'language') {
        return notice({
          title: `locale "${locale}" falls back to "${resolved.locale}".`,
          detail: `Adyen Web uses the requested language, but formats amounts and dates for ${resolved.locale}.`,
          remediation:
            'Use a supported locale for the intended market, or add custom translations keyed by that locale to preserve its amount and date formatting.',
          docsUrl: DOCS_URL,
          impact: 'low',
        });
      }
      return warn({
        title: `locale "${locale}" falls back to en-US.`,
        detail:
          'No supported translation locale shares the requested language. Adyen Web falls back to en-US for language, amounts, and dates.',
        remediation:
          'Update the locale property in your AdyenCheckout configuration to a locale included in the Adyen Web translations list, or add custom translations for this locale.',
        docsUrl:
          'https://github.com/Adyen/adyen-web/tree/522975889a4287fe9c81cc138fcf3457e6bd5a6e/packages/server/translations',
      });
    }

    if (evidence.state === 'unobserved' && evidence.reason === 'no-config') {
      return skip('Locale check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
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
