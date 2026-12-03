/**
Adyen endpoint — what a URL means to Adyen Web: whether its host is Adyen's,
the role it plays (CDN assets, checkoutshopper, Checkout API, analytics),
and the environment and region its host names. It also resolves the origins
Adyen Web derives from its `environment` option, reads Adyen Web API and
translation paths, and knows the scripts Adyen Web inserts for payment methods.

Content scripts bundle this module inline, so it must not depend on
anything but types.
*/

import type { AdyenEnvironment, AdyenRegion } from './types.js';

/**
The part an Adyen host plays for Adyen Web.
*/
type AdyenEndpointRole = 'cdn' | 'checkoutshopper' | 'checkout-api' | 'analytics' | 'other';

/**
An Adyen host read as an Adyen Web endpoint.
*/
export interface AdyenEndpoint {
  readonly role: AdyenEndpointRole;
  /**
  Environment the host names, such as live in checkoutshopper-live; null when it names none.
  */
  readonly environment: AdyenEnvironment | null;
  /**
  Live region the host names, such as US in checkoutshopper-live-us; null when it names none.
  */
  readonly namedRegion: AdyenRegion | null;
}

/**
Origins Adyen Web uses for API calls, CDN images and translations, and checkout analytics.
*/
interface AdyenWebOrigins {
  readonly api: string;
  readonly cdn: string;
  readonly analytics: string;
}

const REGION_TOKENS: Readonly<Record<string, AdyenRegion>> = {
  eu: 'EU',
  us: 'US',
  au: 'AU',
  apse: 'APSE',
  in: 'IN',
  nea: 'NEA',
};

const CHECKOUT_ROLES: ReadonlySet<AdyenEndpointRole> = new Set([
  'cdn',
  'checkoutshopper',
  'checkout-api',
  'analytics',
]);

/**
A test or live label, optionally with a region token, as in checkout-live-us.adyenpayments.com.
*/
const ENVIRONMENT_LABEL = /(?:^|[.-])(test|live)(?:-([a-z]+))?(?=[.-])/;
const CHECKOUT_API_LABEL = /(?:^|-)checkout-(?:test|live)/;
/**
SDK asset paths, such as /checkoutshopper/sdk/6.31.0/adyen.js. Other
checkoutshopper paths (risk-data scripts, API calls, images) are not the SDK.
*/
const SDK_ASSET_PATHS = [
  /checkoutshopper-sdk/i,
  /\/checkoutshopper\/sdk\//i,
  /\/sdk\/\d+\.\d+\.\d+\/adyen\.(?:js|css)$/i,
] as const;
const SESSIONS_PATH = /\/v\d+\/sessions(?:\/|$)/;
const PAYMENT_API_PATH = /\/v\d+\/(?:payments\/details|paymentMethods)\b/;
const TRANSLATION_PATH = /\/translations\/([^/]+)\.json$/;

/**
Base URLs Adyen Web v6 derives from the `environment` option for API calls,
CDN images and translations, and checkout analytics.
*/
const ADYEN_WEB_ORIGINS = {
  test: {
    api: 'https://checkoutshopper-test.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-test.adyen.com/checkoutanalytics/',
  },
  live: {
    api: 'https://checkoutshopper-live.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live.adyen.com/checkoutanalytics/',
  },
  'live-us': {
    api: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live-us.adyen.com/checkoutanalytics/',
  },
  'live-au': {
    api: 'https://checkoutshopper-live-au.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live-au.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live-au.adyen.com/checkoutanalytics/',
  },
  'live-apse': {
    api: 'https://checkoutshopper-live-apse.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live-apse.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live-apse.adyen.com/checkoutanalytics/',
  },
  'live-in': {
    api: 'https://checkoutshopper-live-in.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live-in.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live-in.adyen.com/checkoutanalytics/',
  },
  'live-nea': {
    api: 'https://checkoutshopper-live-nea.adyen.com/checkoutshopper/',
    cdn: 'https://checkoutshopper-live-nea.cdn.adyen.com/checkoutshopper/',
    analytics: 'https://checkoutanalytics-live-nea.adyen.com/checkoutanalytics/',
  },
} as const satisfies Readonly<Record<string, AdyenWebOrigins>>;

/**
URL match patterns for Adyen checkout analytics hosts. Browser request
filters cannot wildcard the middle of a host, so each host is listed.
*/
export const ANALYTICS_URL_PATTERNS: readonly string[] = [
  'test',
  'live',
  'live-us',
  'live-au',
  'live-apse',
  'live-in',
  'live-nea',
].map((environment) => `*://checkoutanalytics-${environment}.adyen.com/*`);

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
Returns true for hosts on Adyen-controlled domains (adyen.com, adyenpayments.com).
*/
function isAdyenHost(host: string): boolean {
  const normalized = host.toLowerCase();
  return (
    normalized === 'adyen.com' ||
    normalized.endsWith('.adyen.com') ||
    normalized === 'adyenpayments.com' ||
    normalized.endsWith('.adyenpayments.com')
  );
}

function roleOf(host: string): AdyenEndpointRole {
  if (host.endsWith('.cdn.adyen.com')) return 'cdn';
  if (host.startsWith('checkoutshopper-')) return 'checkoutshopper';
  if (host.startsWith('checkoutanalytics')) return 'analytics';
  return CHECKOUT_API_LABEL.test(host) ? 'checkout-api' : 'other';
}

function readEnvironment(host: string): Omit<AdyenEndpoint, 'role'> {
  const match = ENVIRONMENT_LABEL.exec(host);
  if (match === null) return { environment: null, namedRegion: null };
  if (match[1] === 'test') return { environment: 'test', namedRegion: null };
  const token = match[2];
  const namedRegion = token === undefined ? null : (REGION_TOKENS[token] ?? 'unknown');
  return { environment: namedRegion === 'IN' ? 'live-in' : 'live', namedRegion };
}

/**
Reads a URL as an Adyen Web endpoint, or returns null for non-Adyen and unparsable URLs.
*/
export function readAdyenEndpoint(url: string): AdyenEndpoint | null {
  const host = parseUrl(url)?.hostname ?? null;
  return host === null || !isAdyenHost(host)
    ? null
    : { role: roleOf(host), ...readEnvironment(host) };
}

/**
Region an endpoint serves: the region its host names, else EU for a live
Checkout endpoint that names none. Test endpoints are global, so null.
*/
export function servedRegion(endpoint: AdyenEndpoint): AdyenRegion | null {
  if (endpoint.namedRegion !== null) return endpoint.namedRegion;
  return endpoint.environment === 'live' && CHECKOUT_ROLES.has(endpoint.role) ? 'EU' : null;
}

/**
The Adyen Web `environment` option an endpoint's host names, such as live-us; null when it names none.
*/
export function environmentOption(endpoint: AdyenEndpoint): string | null {
  const { environment, namedRegion } = endpoint;
  return environment !== 'live' || namedRegion === null || namedRegion === 'unknown'
    ? environment
    : `live-${namedRegion.toLowerCase()}`;
}

function isAdyenWebEnvironment(name: string): name is keyof typeof ADYEN_WEB_ORIGINS {
  return Object.hasOwn(ADYEN_WEB_ORIGINS, name);
}

/**
Reads an Adyen Web `environment` option, such as live-us, as the environment
and region it selects: plain live is EU, and test is global, so it has no
region. Like Adyen Web, it only lowercases the option; it returns null for
any other name, which Adyen Web sends to the default live origins.
*/
export function readEnvironmentOption(
  option: string
): { readonly environment: AdyenEnvironment; readonly region: AdyenRegion | null } | null {
  const name = option.toLowerCase();
  if (!isAdyenWebEnvironment(name)) return null;
  if (name === 'test') return { environment: 'test', region: null };
  const region = REGION_TOKENS[name.slice('live-'.length)] ?? 'EU';
  return { environment: region === 'IN' ? 'live-in' : 'live', region };
}

/**
Origins Adyen Web uses for an `environment` option. Mirrors Adyen Web v6:
names are lowercased and unknown names fall back to the default live origins.
*/
function resolveAdyenWebOrigins(environment: string): AdyenWebOrigins {
  const name = environment.toLowerCase();
  return isAdyenWebEnvironment(name) ? ADYEN_WEB_ORIGINS[name] : ADYEN_WEB_ORIGINS.live;
}

/**
A request Adyen Web makes, and what it is for.
*/
interface AdyenWebRequest {
  readonly url: string;
  readonly purpose: string;
}

/**
The requests Adyen Web makes for an `environment` option, by the CSP
directive that governs them: the Checkout API paths (v1 calls such as
Sessions, v3 BIN lookups, payment status polling, and utility calls such as
Pix Pay by Bank) and analytics, translations
when they come from the CDN rather than the bundled en-US, and payment
method logos.
*/
export function readAdyenWebRequests(
  environment: string,
  areTranslationsFromCdn: boolean
): Readonly<Record<'connect-src' | 'img-src', readonly AdyenWebRequest[]>> {
  const origins = resolveAdyenWebOrigins(environment);
  return {
    'connect-src': [
      { url: `${origins.api}v1/`, purpose: 'checkout API' },
      { url: `${origins.api}v3/bin/binLookup`, purpose: 'card BIN lookups' },
      { url: `${origins.api}services/PaymentInitiation/v1/status`, purpose: 'payment status' },
      { url: `${origins.api}utility/v1/`, purpose: 'utility API' },
      { url: `${origins.analytics}v3/analytics`, purpose: 'checkout analytics' },
      ...(areTranslationsFromCdn ? [{ url: `${origins.cdn}sdk/`, purpose: 'translations' }] : []),
    ],
    'img-src': [{ url: `${origins.cdn}images/logos/card.svg`, purpose: 'logos' }],
  };
}

/**
Returns true when a URL refers to an Adyen-hosted Adyen Web SDK asset (script
or CSS). Auxiliary Adyen resources, such as the risk-data collection script,
are not SDK assets.
*/
export function isAdyenCheckoutResource(url: string): boolean {
  const parsed = parseUrl(url);
  return (
    parsed !== null &&
    isAdyenHost(parsed.hostname) &&
    SDK_ASSET_PATHS.some((pattern) => pattern.test(parsed.pathname))
  );
}

/**
Scripts Adyen Web v6 inserts for payment methods (`utils/Script.ts`), by URL
without the query, and the payment method each serves. PayPal also serves
Fastlane.
*/
const PAYMENT_METHOD_SCRIPTS: readonly (readonly [address: string, paymentMethod: string])[] = [
  ['https://pay.google.com/gp/p/js/pay.js', 'Google Pay'],
  ['https://applepay.cdn-apple.com/jsapi/', 'Apple Pay'],
  ['https://www.paypal.com/sdk/js', 'PayPal'],
  ['https://x.klarnacdn.net/kp/lib/v1/api.js', 'Klarna'],
  ['https://static-eu.payments-amazon.com/checkout.js', 'Amazon Pay'],
  ['https://static-na.payments-amazon.com/checkout.js', 'Amazon Pay'],
  ['https://kit.cash.app/v1/pay.js', 'Cash App Pay'],
  ['https://sandbox.kit.cash.app/v1/pay.js', 'Cash App Pay'],
  [
    'https://assets.secure.checkout.visa.com/checkout-widget/resources/js/src-i-adapter/visa-sdk.js',
    'Click to Pay',
  ],
  [
    'https://sandbox-assets.secure.checkout.visa.com/checkout-widget/resources/js/src-i-adapter/visa-sdk.js',
    'Click to Pay',
  ],
  ['https://src.mastercard.com/sdk/srcsdk.mastercard.js', 'Click to Pay'],
  ['https://sandbox.src.mastercard.com/sdk/srcsdk.mastercard.js', 'Click to Pay'],
];
/**
The passkey SDK of Pix Pay by Bank, served from the Adyen CDN of the configured environment.
*/
const PASSKEY_SDK_PATH = '/checkoutshopper/js/adyenpasskey/';

/**
Reads a script URL as one Adyen Web inserts for a payment method, returning
the payment method, or null for any other script.
*/
export function readPaymentMethodScript(url: string): string | null {
  const parsed = parseUrl(url);
  if (parsed === null) return null;
  if (isAdyenHost(parsed.hostname) && parsed.pathname.startsWith(PASSKEY_SDK_PATH)) {
    return 'Pix Pay by Bank';
  }
  const address = `${parsed.origin}${parsed.pathname}`;
  return (
    PAYMENT_METHOD_SCRIPTS.find(
      ([prefix]) => address === prefix || (prefix.endsWith('/') && address.startsWith(prefix))
    )?.[1] ?? null
  );
}

/**
Returns true for the Adyen-hosted secured fields page that Card, Custom Card, and Drop-in card
forms load into their iframes.
*/
export function isSecuredFieldsResource(url: string): boolean {
  const parsed = parseUrl(url);
  return (
    parsed !== null &&
    isAdyenHost(parsed.hostname) &&
    parsed.pathname.toLowerCase().includes('/securedfields/')
  );
}

/**
Returns true for Sessions API paths, such as /v1/sessions/{id}/setup, on an Adyen host. Other
hosts use the same path for unrelated APIs, such as login sessions, and Adyen Web always calls
Adyen's own in the Sessions flow.
*/
export function isSessionsRequest(url: string): boolean {
  const parsed = parseUrl(url);
  return parsed !== null && isAdyenHost(parsed.hostname) && SESSIONS_PATH.test(parsed.pathname);
}

/**
Returns true for Checkout API paths Adyen Web calls or merchants proxy: Adyen's sessions, and
payment methods and payment details on any host.
*/
export function isCheckoutApiRequest(url: string): boolean {
  return isSessionsRequest(url) || PAYMENT_API_PATH.test(url);
}

/**
Reads the locale of an Adyen Web translation file path, such as /translations/nl-NL.json.
*/
export function readTranslationLocale(url: string): string | null {
  const locale = TRANSLATION_PATH.exec(url)?.[1];
  return locale === undefined || locale === '' ? null : locale;
}
