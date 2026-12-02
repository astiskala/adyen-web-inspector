/**
Security checks (`security`) — HTTPS, Subresource Integrity, response headers, Adyen iframe
referrer policy, and API key exposure.
*/

import type { ImplementationAttributes } from '../../shared/types.js';
import { isAdyenCheckoutResource, readAdyenEndpoint } from '../../shared/adyen-endpoint.js';
import { SKIP_REASONS } from './constants.js';
import { readDocumentHeader, type DocumentHeaderEvidence } from './page-policy.js';
import { createRegistry } from './registry.js';

const PCI_GUIDE_URL = 'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/';

const SRI_URL =
  'https://docs.adyen.com/online-payments/web-best-practices/#implement-subresource-integrity-hashes';

const STRINGS = {
  HTTPS_SKIP_TITLE: 'HTTPS check skipped.',
  HTTPS_SKIP_REASON: 'Not required for test environment.',
  HTTPS_PASS_TITLE: 'Live environment served over HTTPS.',
  HTTPS_FAIL_TITLE: 'Live environment must be served over HTTPS.',
  // HTTPS_FAIL_DETAIL stays inline (dynamic: uses pageProtocol)
  HTTPS_FAIL_REMEDIATION:
    'Configure TLS/SSL on your server and redirect all HTTP requests to HTTPS before the checkout page loads. Serving a live payment form over plain HTTP exposes card data and session tokens to network interception.',
  HTTPS_FAIL_URL: PCI_GUIDE_URL,

  SRI_SCRIPT_SKIP_TITLE: 'SRI script check skipped.',
  SRI_SCRIPT_SKIP_REASON: 'No Adyen CDN script tags found.',
  // SRI_SCRIPT_FAIL_TITLE stays inline (dynamic: uses missing.length)
  SRI_SCRIPT_FAIL_DETAIL:
    'Without SRI, a compromised CDN response could inject malicious JavaScript into checkout.',
  SRI_SCRIPT_FAIL_REMEDIATION:
    'Add integrity and crossorigin="anonymous" attributes to Adyen CDN script tags.',
  SRI_SCRIPT_FAIL_URL: SRI_URL,
  SRI_SCRIPT_PASS_TITLE: 'Adyen script tags have SRI attributes.',

  SRI_CSS_SKIP_TITLE: 'SRI CSS check skipped.',
  SRI_CSS_SKIP_REASON: 'No Adyen CDN stylesheets found.',
  // SRI_CSS_WARN_TITLE stays inline (dynamic: uses missing.length)
  SRI_CSS_WARN_DETAIL:
    'Without SRI, checkout stylesheets can be tampered with and alter payment form behavior.',
  SRI_CSS_WARN_REMEDIATION:
    'Add integrity and crossorigin="anonymous" attributes to Adyen CDN stylesheet links.',
  SRI_CSS_WARN_URL: SRI_URL,
  SRI_CSS_PASS_TITLE: 'Adyen stylesheet links have SRI attributes.',

  REFERRER_POLICY_SKIP_TITLE: 'Referrer-Policy check skipped.',
  REFERRER_POLICY_NOT_SET_NOTICE_TITLE: 'Referrer-Policy header is not set.',
  REFERRER_POLICY_NOTICE_DETAIL:
    'A missing or overly permissive referrer policy can leak checkout URL data to third-party origins.',
  REFERRER_POLICY_NOTICE_REMEDIATION:
    'Add a Referrer-Policy header set to strict-origin-when-cross-origin.',
  REFERRER_POLICY_NOTICE_URL: 'https://owasp.org/www-project-secure-headers/#referrer-policy',

  XCTO_SKIP_TITLE: 'X-Content-Type-Options check skipped.',
  XCTO_PASS_TITLE: 'X-Content-Type-Options: nosniff is set.',
  XCTO_NOTICE_TITLE: 'X-Content-Type-Options: nosniff is not set.',
  XCTO_NOTICE_DETAIL:
    'Without nosniff, browsers may MIME-sniff responses and execute files as unexpected content types.',
  XCTO_NOTICE_REMEDIATION: 'Add an X-Content-Type-Options: nosniff header.',
  XCTO_NOTICE_URL: 'https://owasp.org/www-project-secure-headers/#x-content-type-options',

  XSS_SKIP_TITLE: 'X-XSS-Protection check skipped.',
  XSS_PASS_TITLE: 'X-XSS-Protection is absent or disabled (correct).',
  XSS_NOTICE_TITLE: 'X-XSS-Protection is set. This is not recommended for modern browsers.',
  XSS_NOTICE_DETAIL:
    'Legacy X-XSS-Protection behavior is inconsistent and should not be relied on for XSS defense.',
  XSS_NOTICE_REMEDIATION: 'Remove the X-XSS-Protection header entirely, or set it to 0.',
  XSS_NOTICE_URL: 'https://owasp.org/www-project-secure-headers/#x-xss-protection',

  HSTS_SKIP_TITLE: 'HSTS check skipped.',
  HSTS_SKIP_REASON: 'Not required for test environment.',
  HSTS_PASS_TITLE: 'HSTS header is present.',
  HSTS_NOTICE_TITLE: 'HSTS header is missing on a live environment.',
  HSTS_NOTICE_DETAIL:
    'Without HSTS, browsers can be downgraded to HTTP on later visits, exposing checkout traffic.',
  HSTS_NOTICE_REMEDIATION: 'Add a Strict-Transport-Security header to your live checkout page.',
  HSTS_NOTICE_URL: 'https://owasp.org/www-project-secure-headers/#strict-transport-security',

  IFRAME_RP_NO_ADYEN_INFO_TITLE: 'No Adyen iframes detected.',
  IFRAME_RP_PASS_TITLE: 'All Adyen iframes have referrerpolicy.',
  IFRAME_RP_MISSING_INFO_TITLE: 'Some Adyen iframes are missing referrerpolicy.',
  IFRAME_RP_MISSING_INFO_DETAIL:
    'Add a referrerpolicy attribute to each Adyen iframe element. See: https://developer.mozilla.org/en-US/docs/Web/HTML/Element/iframe#referrerpolicy',

  API_KEY_PASS_TITLE: 'No API key detected in frontend code.',
  API_KEY_FAIL_TITLE: 'API key detected in frontend code.',
  API_KEY_FAIL_DETAIL:
    'An Adyen API key was found in client-side code. API keys are server-side credentials and must never be exposed in the browser. Even though CORS prevents direct use from the frontend, an exposed key is a credential leak.',
  API_KEY_FAIL_REMEDIATION:
    'Remove the API key from all frontend code. Use a client key for frontend authentication. API keys must only be used in server-to-server calls.',
  API_KEY_FAIL_URL: 'https://docs.adyen.com/development-resources/api-credentials',
} as const;

const CATEGORY = 'security' as const;

const ACCEPTED_REFERRER_POLICIES: ReadonlySet<string> = new Set([
  'strict-origin-when-cross-origin',
  'strict-origin',
  'no-referrer',
  'same-origin',
]);
const REFERRER_POLICY_TOKENS: ReadonlySet<string> = new Set([
  ...ACCEPTED_REFERRER_POLICIES,
  'no-referrer-when-downgrade',
  'origin',
  'origin-when-cross-origin',
  'unsafe-url',
]);

/**
The policy a browser applies from a Referrer-Policy value: the last token it
understands, so a list can name a newer policy with an older fallback first.
*/
function appliedReferrerPolicy(value: string): string | undefined {
  return value
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .findLast((token) => REFERRER_POLICY_TOKENS.has(token));
}

/**
Chromium reads only the first comma-separated value of X-Content-Type-Options.
*/
const NOSNIFF_FIRST_VALUE = /^\s*nosniff\s*(?:,|$)/i;

const DISABLED_XSS_PROTECTION_VALUES: ReadonlySet<string | null> = new Set([null, '', '0']);

interface SriAttributableResource {
  readonly integrity?: string;
  readonly crossorigin?: string;
}

function hasMissingSriAttributes(resource: SriAttributableResource): boolean {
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
function valueOf(header: Exclude<DocumentHeaderEvidence, { state: 'unavailable' }>): string | null {
  return header.state === 'present' ? header.value : null;
}

function isLiveEnvironment(attributes: ImplementationAttributes): boolean {
  const environment = attributes.environment.value;
  return environment === 'live' || environment === 'live-in';
}

export const SECURITY_CHECKS = createRegistry(CATEGORY)
  .add('security-https', (payload, { attributes, pass, fail, skip }) => {
    if (!isLiveEnvironment(attributes)) {
      return skip(STRINGS.HTTPS_SKIP_TITLE, STRINGS.HTTPS_SKIP_REASON);
    }

    const { pageProtocol } = payload.page;
    return pageProtocol === 'https:'
      ? pass(STRINGS.HTTPS_PASS_TITLE)
      : fail(
          STRINGS.HTTPS_FAIL_TITLE,
          `Page protocol is "${pageProtocol}". Payment pages on live environments must use HTTPS.`,
          STRINGS.HTTPS_FAIL_REMEDIATION,
          STRINGS.HTTPS_FAIL_URL
        );
  })
  // SRI Checks
  .add('security-sri-script', (payload, { pass, fail, skip }) => {
    const { scripts } = payload.page;
    const adyenScripts = scripts.filter((s) => isAdyenCheckoutResource(s.src));

    if (adyenScripts.length === 0) {
      return skip(STRINGS.SRI_SCRIPT_SKIP_TITLE, STRINGS.SRI_SCRIPT_SKIP_REASON);
    }

    const missing = adyenScripts.filter(hasMissingSriAttributes);
    return missing.length > 0
      ? fail(
          `${missing.length} Adyen script tag(s) missing SRI attributes.`,
          STRINGS.SRI_SCRIPT_FAIL_DETAIL,
          STRINGS.SRI_SCRIPT_FAIL_REMEDIATION,
          STRINGS.SRI_SCRIPT_FAIL_URL
        )
      : pass(STRINGS.SRI_SCRIPT_PASS_TITLE);
  })
  .add(
    'security-sri-css',
    (payload, { pass, warn, skip }) => {
      const { links } = payload.page;
      const adyenLinks = links.filter((l) => isAdyenCheckoutResource(l.href));

      if (adyenLinks.length === 0) {
        return skip(STRINGS.SRI_CSS_SKIP_TITLE, STRINGS.SRI_CSS_SKIP_REASON);
      }

      const missing = adyenLinks.filter(hasMissingSriAttributes);
      return missing.length > 0
        ? warn(
            `${missing.length} Adyen stylesheet link(s) missing SRI attributes.`,
            STRINGS.SRI_CSS_WARN_DETAIL,
            STRINGS.SRI_CSS_WARN_REMEDIATION,
            STRINGS.SRI_CSS_WARN_URL
          )
        : pass(STRINGS.SRI_CSS_PASS_TITLE);
    },
    { warnImpact: 'high' }
  )
  // Header Checks
  .add(
    'security-referrer-policy',
    (payload, { pass, notice, skip }) => {
      const header = readDocumentHeader(payload, 'Referrer-Policy');
      if (header.state === 'unavailable') {
        return skip(STRINGS.REFERRER_POLICY_SKIP_TITLE, SKIP_REASONS.HEADERS_UNAVAILABLE);
      }
      const value = valueOf(header);
      const applied = value === null ? undefined : appliedReferrerPolicy(value);
      if (applied !== undefined && ACCEPTED_REFERRER_POLICIES.has(applied)) {
        return pass(`Referrer-Policy is set to "${value}".`);
      }
      return notice(
        value === null || value === ''
          ? STRINGS.REFERRER_POLICY_NOT_SET_NOTICE_TITLE
          : `Referrer-Policy is "${value}". Consider using the recommended value.`,
        STRINGS.REFERRER_POLICY_NOTICE_DETAIL,
        STRINGS.REFERRER_POLICY_NOTICE_REMEDIATION,
        STRINGS.REFERRER_POLICY_NOTICE_URL
      );
    },
    { noticeImpact: 'low' }
  )
  .add(
    'security-x-content-type',
    (payload, { pass, notice, skip }) => {
      const header = readDocumentHeader(payload, 'X-Content-Type-Options');
      if (header.state === 'unavailable') {
        return skip(STRINGS.XCTO_SKIP_TITLE, SKIP_REASONS.HEADERS_UNAVAILABLE);
      }
      return NOSNIFF_FIRST_VALUE.test(valueOf(header) ?? '')
        ? pass(STRINGS.XCTO_PASS_TITLE)
        : notice(
            STRINGS.XCTO_NOTICE_TITLE,
            STRINGS.XCTO_NOTICE_DETAIL,
            STRINGS.XCTO_NOTICE_REMEDIATION,
            STRINGS.XCTO_NOTICE_URL
          );
    },
    { noticeImpact: 'low' }
  )
  .add(
    'security-xss-protection',
    (payload, { pass, notice, skip }) => {
      const header = readDocumentHeader(payload, 'X-XSS-Protection');
      if (header.state === 'unavailable') {
        return skip(STRINGS.XSS_SKIP_TITLE, SKIP_REASONS.HEADERS_UNAVAILABLE);
      }
      return DISABLED_XSS_PROTECTION_VALUES.has(valueOf(header))
        ? pass(STRINGS.XSS_PASS_TITLE)
        : notice(
            STRINGS.XSS_NOTICE_TITLE,
            STRINGS.XSS_NOTICE_DETAIL,
            STRINGS.XSS_NOTICE_REMEDIATION,
            STRINGS.XSS_NOTICE_URL
          );
    },
    { noticeImpact: 'low' }
  )
  .add(
    'security-hsts',
    (payload, { attributes, pass, notice, skip }) => {
      if (!isLiveEnvironment(attributes)) {
        return skip(STRINGS.HSTS_SKIP_TITLE, STRINGS.HSTS_SKIP_REASON);
      }
      const header = readDocumentHeader(payload, 'Strict-Transport-Security');
      if (header.state === 'unavailable') {
        return skip(STRINGS.HSTS_SKIP_TITLE, SKIP_REASONS.HEADERS_UNAVAILABLE);
      }
      const value = valueOf(header);
      return value === null || value === ''
        ? notice(
            STRINGS.HSTS_NOTICE_TITLE,
            STRINGS.HSTS_NOTICE_DETAIL,
            STRINGS.HSTS_NOTICE_REMEDIATION,
            STRINGS.HSTS_NOTICE_URL
          )
        : pass(STRINGS.HSTS_PASS_TITLE);
    },
    { noticeImpact: 'low' }
  )
  .add('security-iframe-referrerpolicy', (payload, { pass, info }) => {
    const { iframes } = payload.page;
    const adyenIframes = iframes.filter(
      (f) => f.src !== undefined && readAdyenEndpoint(f.src) !== null
    );
    if (adyenIframes.length === 0) return info(STRINGS.IFRAME_RP_NO_ADYEN_INFO_TITLE);

    const missing = adyenIframes.filter(
      (f) => f.referrerpolicy === undefined || f.referrerpolicy === ''
    );
    return missing.length === 0
      ? pass(STRINGS.IFRAME_RP_PASS_TITLE)
      : info(STRINGS.IFRAME_RP_MISSING_INFO_TITLE, STRINGS.IFRAME_RP_MISSING_INFO_DETAIL);
  })
  .add('security-api-key-exposed', (payload, { pass, fail }) =>
    payload.page.apiKeyDetected === true
      ? fail(
          STRINGS.API_KEY_FAIL_TITLE,
          STRINGS.API_KEY_FAIL_DETAIL,
          STRINGS.API_KEY_FAIL_REMEDIATION,
          STRINGS.API_KEY_FAIL_URL
        )
      : pass(STRINGS.API_KEY_PASS_TITLE)
  )
  .getChecks();
