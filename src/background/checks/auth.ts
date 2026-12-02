/**
Authentication checks (`auth`) — client key, rejected client-side requests, country code,
and locale.
*/

import { readAdyenEndpoint } from '../../shared/adyen-endpoint.js';
import { ORIGIN_KEY_PREFIX } from '../../shared/constants.js';
import { resolveCheckoutLocale } from '../../shared/checkout-locale.js';
import { readCheckoutField } from '../../shared/scan-evidence.js';
import type { InferenceSignal } from '../../shared/types.js';
import { SKIP_REASONS } from './constants.js';
import { createRegistry } from './registry.js';

const STRINGS = {
  CLIENT_KEY_SKIP_TITLE: 'Client key check skipped.',
  CLIENT_KEY_SKIP_REASON: 'Client key not detected.',
  CLIENT_KEY_PASS_TITLE: 'Client key (not an origin key) is in use.',
  CLIENT_KEY_WARN_TITLE: 'Origin key detected. Migrate to a client key.',
  // CLIENT_KEY_WARN_DETAIL stays inline (dynamic: uses clientKey.slice(0, 12))
  CLIENT_KEY_WARN_REMEDIATION:
    'Generate a client key in the Adyen Customer Area (Developers → API credentials → Client-side integration) and replace the origin key in your checkout configuration. Origin keys are deprecated and will eventually stop working.',
  CLIENT_KEY_WARN_URL:
    'https://docs.adyen.com/development-resources/client-side-authentication/migrate-from-origin-key-to-client-key/',

  COUNTRY_CODE_SKIP_TITLE: 'Country code check skipped.',
  COUNTRY_CODE_PARTIAL_NOTICE_TITLE: 'countryCode presence cannot be verified.',
  COUNTRY_CODE_PARTIAL_NOTICE_DETAIL:
    'Only partial checkout configuration was observed; countryCode absence cannot be verified.',
  COUNTRY_CODE_PASS_TITLE: 'countryCode is set correctly.',
  COUNTRY_CODE_FAIL_TITLE: 'countryCode is not set in the checkout configuration.',
  COUNTRY_CODE_FAIL_DETAIL:
    "countryCode is required to ensure the correct payment methods are shown for the shopper's country.",
  COUNTRY_CODE_FAIL_REMEDIATION:
    "Set the countryCode property in your AdyenCheckout configuration to the ISO 3166-1 alpha-2 code for the shopper's country. This is required to display the correct payment methods for that market and to route the payment correctly.",
  COUNTRY_CODE_FAIL_URL:
    'https://docs.adyen.com/online-payments/upgrade-your-integration/upgrade-to-web-v6/',
  COUNTRY_CODE_SESSIONS_NOTICE_TITLE:
    'countryCode is not set in the checkout configuration; confirm the session sets it.',
  COUNTRY_CODE_SESSIONS_NOTICE_DETAIL:
    'In the Sessions flow, countryCode can be set in the /sessions request instead of AdyenCheckout. The inspector cannot see that server-side request.',
  COUNTRY_CODE_SESSIONS_NOTICE_REMEDIATION:
    "Confirm that your /sessions request includes the shopper's countryCode, or set countryCode in your AdyenCheckout configuration.",

  LOCALE_SKIP_TITLE: 'Locale check skipped.',
  LOCALE_PARTIAL_NOTICE_TITLE: 'locale presence cannot be verified.',
  LOCALE_PARTIAL_NOTICE_DETAIL:
    'Only partial checkout configuration was observed; locale absence cannot be verified.',
  LOCALE_PASS_TITLE: 'locale is set correctly.',
  LOCALE_MISSING_WARN_TITLE: 'locale is not set, so Adyen Web uses en-US.',
  LOCALE_MISSING_WARN_DETAIL:
    'Without locale, Adyen Web shows checkout in en-US and formats amounts and dates for en-US, whatever the shopper or browser language.',
  LOCALE_SESSIONS_NOTICE_TITLE:
    'locale is not set in the checkout configuration; confirm the session sets shopperLocale.',
  LOCALE_SESSIONS_NOTICE_DETAIL:
    'In the Sessions flow, Adyen Web uses the shopperLocale of the /sessions request when locale is not set, and en-US when neither is. The inspector cannot see that server-side request.',
  LOCALE_SESSIONS_NOTICE_REMEDIATION:
    "Confirm that your /sessions request includes the shopper's shopperLocale, or set locale in your AdyenCheckout configuration.",
  LOCALE_MISSING_WARN_REMEDIATION:
    'Set the locale property in your AdyenCheckout configuration to an IETF language tag (such as en-US or nl-NL) that is supported by Adyen Web. This ensures consistent language and number formatting for shoppers regardless of their browser settings.',
  LOCALE_MISSING_WARN_URL: 'https://docs.adyen.com/online-payments/build-your-integration/',
  LOCALE_FALLBACK_REMEDIATION:
    'Use a supported locale for the intended market, or add custom translations keyed by that locale to preserve its amount and date formatting.',
  // LOCALE_FALLBACK_TITLE and DETAIL stay inline (dynamic: requested and resolved locales).
  // LOCALE_UNSUPPORTED_WARN_TITLE stays inline (dynamic: uses config.locale)
  LOCALE_UNSUPPORTED_WARN_DETAIL:
    'No supported translation locale shares the requested language. Adyen Web falls back to en-US for language, amounts, and dates.',
  LOCALE_UNSUPPORTED_WARN_REMEDIATION:
    'Update the locale property in your AdyenCheckout configuration to a locale string included in the Adyen Web server translations list. Using an unsupported locale may result in an unexpected language fallback for shoppers.',
  LOCALE_UNSUPPORTED_WARN_URL:
    'https://github.com/Adyen/adyen-web/tree/522975889a4287fe9c81cc138fcf3457e6bd5a6e/packages/server/translations',

  KEY_REJECTED_SKIP_TITLE: 'Client key authorization check skipped.',
  KEY_REJECTED_SKIP_REASON: 'No HTTP status codes from Adyen client-side endpoints were observed.',
  KEY_REJECTED_PASS_TITLE: 'Adyen accepted the captured client-side requests.',
  KEY_REJECTED_FAIL_TITLE: 'Adyen rejected client-side requests from this page.',
  KEY_REJECTED_FAIL_REMEDIATION:
    'Check that the client key belongs to the same environment as your checkout configuration, and add this page origin to the allowed origins of the API credential that owns the client key.',
  KEY_REJECTED_FAIL_URL:
    'https://docs.adyen.com/development-resources/client-side-authentication/#allowed-origins',
} as const;

const CATEGORY = 'auth' as const;
const REJECTED_STATUS_CODES = new Set([401, 403]);

/**
Checkoutshopper and analytics endpoints authenticate the browser with the client key.
*/
function isClientKeyAuthenticated(url: string): boolean {
  const role = readAdyenEndpoint(url)?.role;
  return role === 'checkoutshopper' || role === 'analytics';
}

/**
Where an inferred value was observed, for notice wording.
*/
function inferredFrom(signal: InferenceSignal | undefined): string {
  return signal === 'page-json' ? 'in JSON the page parsed' : 'in an Adyen request';
}

// Paths and query strings can contain the client key, so only the origin is reported.
function describeRejectedRequests(
  requests: readonly { url: string; statusCode: number }[]
): string {
  const descriptions = new Set(
    requests.map(({ url, statusCode }) => `HTTP ${statusCode} from ${new URL(url).origin}`)
  );
  return [...descriptions].join(', ');
}

export const AUTH_CHECKS = createRegistry(CATEGORY)
  .add('auth-client-key', (payload, { pass, skip, warn }) => {
    const evidence = readCheckoutField(payload, 'clientKey');

    if (evidence.state !== 'present') {
      return skip(STRINGS.CLIENT_KEY_SKIP_TITLE, STRINGS.CLIENT_KEY_SKIP_REASON);
    }
    const clientKey = evidence.value;

    return clientKey.startsWith(ORIGIN_KEY_PREFIX)
      ? warn(
          STRINGS.CLIENT_KEY_WARN_TITLE,
          `The value "${clientKey.slice(0, 12)}…" starts with "pub.v2." indicating an origin key. Origin keys are deprecated and will be deactivated; checkout will stop working without migrating to client keys.`,
          STRINGS.CLIENT_KEY_WARN_REMEDIATION,
          STRINGS.CLIENT_KEY_WARN_URL
        )
      : pass(STRINGS.CLIENT_KEY_PASS_TITLE);
  })
  .add('auth-client-key-rejected', (payload, { pass, fail, skip }) => {
    const responses = payload.capturedRequests.filter(
      (request) => request.statusCode > 0 && isClientKeyAuthenticated(request.url)
    );
    if (responses.length === 0) {
      return skip(STRINGS.KEY_REJECTED_SKIP_TITLE, STRINGS.KEY_REJECTED_SKIP_REASON);
    }

    const rejected = responses.filter((request) => REJECTED_STATUS_CODES.has(request.statusCode));
    return rejected.length === 0
      ? pass(STRINGS.KEY_REJECTED_PASS_TITLE)
      : fail(
          STRINGS.KEY_REJECTED_FAIL_TITLE,
          `Observed ${describeRejectedRequests(rejected)}. A 401 or 403 from these endpoints usually means the client key is not valid for this environment or this page origin is not an allowed origin for the key. Adyen Web then cannot load card fields or complete Sessions requests.`,
          STRINGS.KEY_REJECTED_FAIL_REMEDIATION,
          STRINGS.KEY_REJECTED_FAIL_URL
        );
  })
  .add('auth-country-code', (payload, { attributes, pass, fail, skip, notice }) => {
    const countryCode = readCheckoutField(payload, 'countryCode');
    if (countryCode.state === 'present') {
      return countryCode.source === 'inferred'
        ? notice(
            STRINGS.COUNTRY_CODE_PARTIAL_NOTICE_TITLE,
            `countryCode "${countryCode.value}" was observed ${inferredFrom(countryCode.signal)}, but its presence in checkout configuration could not be verified.`
          )
        : pass(STRINGS.COUNTRY_CODE_PASS_TITLE);
    }

    if (countryCode.state === 'unobserved' && countryCode.reason === 'no-config') {
      return skip(STRINGS.COUNTRY_CODE_SKIP_TITLE, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (countryCode.state === 'unobserved') {
      return notice(
        STRINGS.COUNTRY_CODE_PARTIAL_NOTICE_TITLE,
        STRINGS.COUNTRY_CODE_PARTIAL_NOTICE_DETAIL
      );
    }

    return attributes.flow.value === 'sessions'
      ? notice(
          STRINGS.COUNTRY_CODE_SESSIONS_NOTICE_TITLE,
          STRINGS.COUNTRY_CODE_SESSIONS_NOTICE_DETAIL,
          STRINGS.COUNTRY_CODE_SESSIONS_NOTICE_REMEDIATION,
          STRINGS.COUNTRY_CODE_FAIL_URL
        )
      : fail(
          STRINGS.COUNTRY_CODE_FAIL_TITLE,
          STRINGS.COUNTRY_CODE_FAIL_DETAIL,
          STRINGS.COUNTRY_CODE_FAIL_REMEDIATION,
          STRINGS.COUNTRY_CODE_FAIL_URL
        );
  })
  .add('auth-locale', (payload, { attributes, pass, skip, warn, notice }) => {
    const evidence = readCheckoutField(payload, 'locale');
    if (evidence.state === 'present') {
      const locale = evidence.value;
      if (evidence.source === 'inferred') {
        return notice(
          STRINGS.LOCALE_PARTIAL_NOTICE_TITLE,
          `locale "${locale}" was observed ${inferredFrom(evidence.signal)}, but its presence in checkout configuration could not be verified.`
        );
      }
      const translations = readCheckoutField(payload, 'customTranslationLocales', {
        includeInferred: false,
      });
      const resolved = resolveCheckoutLocale(
        locale,
        translations.state === 'present' ? translations.value : []
      );
      if (resolved.match === 'exact') return pass(STRINGS.LOCALE_PASS_TITLE);
      if (resolved.match === 'language') {
        return {
          ...notice(
            `locale "${locale}" falls back to "${resolved.locale}".`,
            `Adyen Web uses the requested language, but formats amounts and dates for ${resolved.locale}.`,
            STRINGS.LOCALE_FALLBACK_REMEDIATION,
            STRINGS.LOCALE_MISSING_WARN_URL
          ),
          impact: 'low',
        };
      }
      return warn(
        `locale "${locale}" falls back to en-US.`,
        STRINGS.LOCALE_UNSUPPORTED_WARN_DETAIL,
        STRINGS.LOCALE_UNSUPPORTED_WARN_REMEDIATION,
        STRINGS.LOCALE_UNSUPPORTED_WARN_URL
      );
    }

    if (evidence.state === 'unobserved' && evidence.reason === 'no-config') {
      return skip(STRINGS.LOCALE_SKIP_TITLE, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (evidence.state === 'unobserved') {
      return notice(STRINGS.LOCALE_PARTIAL_NOTICE_TITLE, STRINGS.LOCALE_PARTIAL_NOTICE_DETAIL);
    }
    return attributes.flow.value === 'sessions'
      ? notice(
          STRINGS.LOCALE_SESSIONS_NOTICE_TITLE,
          STRINGS.LOCALE_SESSIONS_NOTICE_DETAIL,
          STRINGS.LOCALE_SESSIONS_NOTICE_REMEDIATION,
          STRINGS.LOCALE_MISSING_WARN_URL
        )
      : warn(
          STRINGS.LOCALE_MISSING_WARN_TITLE,
          STRINGS.LOCALE_MISSING_WARN_DETAIL,
          STRINGS.LOCALE_MISSING_WARN_REMEDIATION,
          STRINGS.LOCALE_MISSING_WARN_URL
        );
  })
  .getChecks();
