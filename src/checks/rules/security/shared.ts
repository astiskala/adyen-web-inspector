/**
What the security rules share: response header and Subresource Integrity readings, how a
Content-Security-Policy is compared with the requests Adyen Web makes, and where a wallet was
observed. Each rule decides its own outcomes in its own file.
*/

import type {
  ImplementationAttributes,
  ScanPayload,
  WalletFrameEvidence,
  WalletMethod,
} from '../../../shared/types.js';
import { readAdyenWebRequests } from '../../../shared/adyen-endpoint.js';
import { ADYEN_WEB_TRANSLATION_LOCALES } from '../../../shared/constants.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import type { CheckContext, CheckOutcome } from '../../define-check.js';
import type { DocumentHeaderEvidence, PagePolicy } from '../../page-policy.js';

// ─── Headers and Subresource Integrity ────────────────────────────────────────

export const OWASP_SECURE_HEADERS_URL = 'https://owasp.org/www-project-secure-headers/';

export const SRI_DOCS_URL =
  'https://docs.adyen.com/online-payments/web-best-practices/#implement-subresource-integrity-hashes';

interface SriAttributableResource {
  readonly integrity?: string;
  readonly crossorigin?: string;
}

/**
Whether an Adyen script or stylesheet lacks a nonempty integrity or crossorigin attribute.
*/
export function hasMissingSriAttributes(resource: SriAttributableResource): boolean {
  return (
    resource.integrity === undefined ||
    resource.integrity === '' ||
    resource.crossorigin === undefined ||
    resource.crossorigin === ''
  );
}

/**
An observed header's value, or null when the document did not send it.
*/
export function headerValue(
  header: Exclude<DocumentHeaderEvidence, { state: 'unavailable' }>
): string | null {
  return header.state === 'present' ? header.value : null;
}

/**
Whether checkout runs against a live Adyen environment.
*/
export function isLiveEnvironment(attributes: ImplementationAttributes): boolean {
  const environment = attributes.environment.value;
  return environment === 'live' || environment === 'live-in';
}

// ─── Content-Security-Policy ──────────────────────────────────────────────────

export const PCI_SCRIPT_SECURITY_DOCS_URL =
  'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security#implement-a-content-security-policy-for-requirement-6-4-3';
export const PCI_EXTERNAL_SOURCES_DOCS_URL =
  'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security#allow-external-sources';

export const CSP_REPORT_ONLY_TITLE = 'Content-Security-Policy is not enforced (report-only).';
export const CSP_REPORT_ONLY_DETAIL =
  'Content-Security-Policy-Report-Only can report violations but does not block scripts, connections, or framing.';

export type EnforcedPolicy = Extract<PagePolicy, { status: 'enforced' }>;

/**
Skips a directive check: not verified when headers are unavailable, not applicable when no
policy is set, which the CSP presence check reports.
*/
export function skipUnenforced(
  policy: Exclude<PagePolicy, EnforcedPolicy>,
  title: string,
  { skip, unverified }: Pick<CheckContext, 'skip' | 'unverified'>
): CheckOutcome {
  return policy.status === 'unavailable'
    ? unverified(title, SKIP_REASONS.HEADERS_UNAVAILABLE)
    : skip(title, 'No Content-Security-Policy header present.');
}

/**
The Adyen Web environment: the configured option, else test when a test signal shows it.
*/
function adyenWebEnvironment(
  payload: ScanPayload,
  attributes: ImplementationAttributes
): string | null {
  const environment = readCheckoutField(payload, 'environment');
  if (environment.state === 'present') return environment.value;
  return attributes.environment.value === 'test' ? 'test' : null;
}

const CDN_TRANSLATION_LANGUAGES = new Set(
  ADYEN_WEB_TRANSLATION_LOCALES.map((locale) => locale.slice(0, 2).toLowerCase())
);

/**
Adyen Web bundles en-US and fetches other supported translations from the CDN.
*/
function areCdnTranslationsFetched(payload: ScanPayload): boolean {
  const locale = readCheckoutField(payload, 'locale');
  if (locale.state !== 'present') return false;
  const language = locale.value.slice(0, 2).toLowerCase();
  return language !== 'en' && CDN_TRANSLATION_LANGUAGES.has(language);
}

export const ADYEN_WEB_ENVIRONMENT_UNKNOWN = 'The Adyen Web environment is unknown.';

type AdyenWebRequest = ReturnType<typeof readAdyenWebRequests>['connect-src'][number];

/**
The requests Adyen Web makes under one directive for the configured environment (see
`readAdyenWebRequests()` in `shared/adyen-endpoint.ts`) that the policy does not allow; null
when the environment is unknown.
*/
export function blockedAdyenWebRequests(
  directive: 'connect-src' | 'img-src',
  policy: EnforcedPolicy,
  payload: ScanPayload,
  attributes: ImplementationAttributes
): readonly AdyenWebRequest[] | null {
  const environment = adyenWebEnvironment(payload, attributes);
  return environment === null
    ? null
    : readAdyenWebRequests(environment, areCdnTranslationsFetched(payload))[directive].filter(
        ({ url }) => !policy.allows(directive, url)
      );
}

/**
Names requests in a finding, each as its origin and purpose.
*/
export function describeRequests(requests: readonly AdyenWebRequest[]): string {
  return requests.map(({ url, purpose }) => `${new URL(url).origin} (${purpose})`).join(', ');
}

// ─── Wallets ──────────────────────────────────────────────────────────────────

export const GOOGLE_PAY_DOCS_URL =
  'https://developers.google.com/pay/api/web/guides/tutorial#js-load';
export const WALLET_NOT_OBSERVED = 'The wallet was not observed in the inspected checkout.';
export const WALLET_CONTEXT_UNKNOWN_REMEDIATION =
  'Confirm that the checkout and every page embedding it are served over HTTPS, and that an embedding iframe delegates payment with allow="payment".';

/**
The frames where the scan observed the wallet's component or wallet-specific analytics.
*/
export function walletFrames(
  { page }: ScanPayload,
  method: WalletMethod
): readonly WalletFrameEvidence[] {
  return (page.walletFrames ?? []).filter(({ methods }) => methods.includes(method));
}

/**
Names a wallet frame in a finding by where it runs, without echoing its URL.
*/
export function walletFrameLabel({ hostname, embedded }: WalletFrameEvidence): string {
  const location = embedded ? 'checkout iframe' : 'top-level checkout';
  return hostname === '' ? `The ${location}` : `The ${location} on ${hostname}`;
}
