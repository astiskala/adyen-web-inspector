import { COMMON_DETAILS, SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader, readPagePolicy } from '../../page-policy.js';
import { PCI_SCRIPT_SECURITY_DOCS_URL } from './shared.js';

const REMEDIATION =
  "Add a frame-ancestors directive that lists only the origins allowed to embed checkout (such as 'self' or 'none') to your Content-Security-Policy, or set an X-Frame-Options: SAMEORIGIN header.";

/**
X-Frame-Options values browsers enforce; ALLOW-FROM and others are ignored.
*/
const ENFORCED_XFO_VALUES: ReadonlySet<string> = new Set(['deny', 'sameorigin']);

/**
Chromium enforces repeated X-Frame-Options values only when they all name
the same enforced value; conflicting values are invalid.
*/
function isFramingDeniedByXfo(value: string): boolean {
  const values = new Set(value.split(',').map((token) => token.trim().toLowerCase()));
  return values.size === 1 && values.values().some((only) => ENFORCED_XFO_VALUES.has(only));
}

export const securityCspFrameAncestors = defineCheck({
  id: 'security-csp-frame-ancestors',
  category: 'security',
  description: [
    'Warns if there is no effective anti-framing policy. Once enforced CSP declares `frame-ancestors`, `X-Frame-Options` does not override it; an unrestricted value still warns. Without `frame-ancestors`, the rule accepts `DENY` or `SAMEORIGIN`. If repeated, the `X-Frame-Options` values must agree.',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, { pass, warn, skip }) => {
    const policy = readPagePolicy(payload);
    if (policy.status === 'unavailable') {
      return skip('CSP frame-ancestors check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    // Browsers ignore X-Frame-Options once a policy declares frame-ancestors.
    if (policy.status === 'enforced' && policy.declares('frame-ancestors')) {
      return policy.restrictive('frame-ancestors') === undefined
        ? warn({
            title: 'CSP frame-ancestors allows framing by any site.',
            detail: `frame-ancestors set to *, or to a scheme such as https:, lets any site embed checkout, and browsers then ignore X-Frame-Options, so checkout can be abused in clickjacking attacks. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
            remediation: REMEDIATION,
            docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
          })
        : pass('CSP frame-ancestors directive is set.');
    }
    const xfo = readDocumentHeader(payload, 'x-frame-options');
    return xfo.state === 'present' && isFramingDeniedByXfo(xfo.value)
      ? pass('X-Frame-Options header denies cross-origin framing.')
      : warn({
          title: 'No frame-ancestors CSP directive or enforced X-Frame-Options header found.',
          detail: `Without anti-framing protection, checkout can be embedded and abused in clickjacking attacks. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
          remediation: REMEDIATION,
          docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
        });
  },
});
