/**
What the security rules share: response header and Subresource Integrity readings, the
Content-Security-Policy directive rules, and the wallet browser-context rules.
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
import { readPagePolicy, type DocumentHeaderEvidence, type PagePolicy } from '../../page-policy.js';

// ─── Headers and Subresource Integrity ────────────────────────────────────────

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
  'Content-Security-Policy-Report-Only can report violations but does not block scripts, connections, or framing. Set an enforced Content-Security-Policy header after testing the policy.';

export type EnforcedPolicy = Extract<PagePolicy, { status: 'enforced' }>;

/**
Skips a directive check when headers are unavailable or no policy is set.
*/
export function skipUnenforced(
  policy: Exclude<PagePolicy, EnforcedPolicy>,
  title: string,
  { skip }: Pick<CheckContext, 'skip'>
): CheckOutcome {
  return skip(
    title,
    policy.status === 'unavailable'
      ? SKIP_REASONS.HEADERS_UNAVAILABLE
      : 'No Content-Security-Policy header present.'
  );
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

interface RequestCheckText {
  readonly skipTitle: string;
  readonly passTitle: string;
  readonly warnTitle: string;
  readonly warnConsequence: string;
  readonly warnRemediation: string;
}

/**
Checks that the policy allows the requests Adyen Web makes under one directive for the
configured environment (see `readAdyenWebRequests()` in `shared/adyen-endpoint.ts`).
*/
export function runRequestCheck(
  directive: 'connect-src' | 'img-src',
  text: RequestCheckText,
  payload: ScanPayload,
  context: Pick<CheckContext, 'attributes' | 'pass' | 'warn' | 'skip'>
): CheckOutcome {
  const { skip, pass, warn } = context;
  const policy = readPagePolicy(payload);
  if (policy.status !== 'enforced') return skipUnenforced(policy, text.skipTitle, context);
  const environment = adyenWebEnvironment(payload, context.attributes);
  if (environment === null) {
    return skip(text.skipTitle, 'The Adyen Web environment could not be determined.');
  }

  const requests = readAdyenWebRequests(environment, areCdnTranslationsFetched(payload));
  const blocked = requests[directive].filter(({ url }) => !policy.allows(directive, url));
  if (blocked.length === 0) return pass(text.passTitle);
  const origins = blocked.map(({ url, purpose }) => `${new URL(url).origin} (${purpose})`);
  return warn({
    title: text.warnTitle,
    detail: `The policy does not allow ${origins.join(', ')}. ${text.warnConsequence}`,
    remediation: text.warnRemediation,
    docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
  });
}

// ─── Wallets ──────────────────────────────────────────────────────────────────

const WALLETS = {
  applepay: {
    name: 'Apple Pay',
    docs: 'https://docs.adyen.com/payment-methods/apple-pay/web-drop-in#apple-pay-with-iframes',
  },
  googlepay: {
    name: 'Google Pay',
    docs: 'https://developers.google.com/pay/api/web/guides/tutorial#js-load',
  },
} as const;

export const GOOGLE_PAY_DOCS_URL = WALLETS.googlepay.docs;
export const WALLET_NOT_OBSERVED = 'The wallet was not observed in the inspected checkout.';

/**
The frames where the scan observed the wallet's component or wallet-specific analytics.
*/
export function walletFrames(
  { page }: ScanPayload,
  method: WalletMethod
): readonly WalletFrameEvidence[] {
  return (page.walletFrames ?? []).filter(({ methods }) => methods.includes(method));
}

function frameLabel({ hostname, embedded }: WalletFrameEvidence): string {
  const location = embedded ? 'checkout iframe' : 'top-level checkout';
  return hostname === '' ? `The ${location}` : `The ${location} on ${hostname}`;
}

/**
Checks the wallet's frames for a secure context and, where the wallet needs it, payment
permission. Chrome cannot grade Apple Pay's permission, so a denial there asks for review.
*/
export function checkWalletContext(
  payload: ScanPayload,
  { pass, fail, skip, notice }: Pick<CheckContext, 'pass' | 'fail' | 'skip' | 'notice'>,
  method: WalletMethod
): CheckOutcome {
  const { name, docs } = WALLETS[method];
  const frames = walletFrames(payload, method);
  if (frames.length === 0) return skip(`${name} browser context`, WALLET_NOT_OBSERVED);
  const insecure = frames.find(({ secureContext }) => secureContext === false);
  if (insecure !== undefined) {
    return fail({
      title: `${name} is not in a secure context`,
      detail: `${frameLabel(insecure)} is not a secure context in Chrome.`,
      remediation: 'Serve the checkout and every page embedding it over trusted HTTPS.',
      docsUrl: docs,
    });
  }

  const denied = frames.find(
    ({ embedded, paymentAllowed }) =>
      paymentAllowed === false && (method === 'googlepay' || embedded)
  );
  if (denied !== undefined) {
    const detail = `${frameLabel(denied)} does not have payment permission in Chrome.`;
    return method === 'googlepay'
      ? fail({
          title: 'Google Pay is blocked by payment permission',
          detail,
          remediation:
            'Delegate payment to the checkout iframe with allow="payment". Check the Permissions-Policy header and every ancestor iframe for restrictions.',
          docsUrl: docs,
        })
      : notice({
          title: 'Verify payment permission for Apple Pay',
          detail,
          remediation:
            'Verify payment permission for the checkout iframe in a supported Safari version.',
          docsUrl: docs,
        });
  }
  const isUnknown = frames.some(
    ({ secureContext, paymentAllowed }) =>
      secureContext !== true || (method === 'googlepay' && paymentAllowed !== true)
  );
  return isUnknown
    ? notice({
        title: `Verify the ${name} browser context`,
        detail:
          'Chrome did not expose the browser context or payment permission for every wallet frame.',
        docsUrl: docs,
      })
    : pass(`${name} browser context checked`);
}
