import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue, OWASP_SECURE_HEADERS_URL } from './shared.js';

const ACCEPTED_POLICIES: ReadonlySet<string> = new Set([
  'strict-origin-when-cross-origin',
  'strict-origin',
  'no-referrer',
  'same-origin',
]);
const POLICY_TOKENS: ReadonlySet<string> = new Set([
  ...ACCEPTED_POLICIES,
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
    .findLast((token) => POLICY_TOKENS.has(token));
}

export const securityReferrerPolicy = defineCheck({
  id: 'security-referrer-policy',
  category: 'security',
  description: [
    'Gives a low-impact notice if the last valid `Referrer-Policy` token is missing or not one of `strict-origin-when-cross-origin`, `strict-origin`, `no-referrer`, or `same-origin`. A missing header leaves the policy to the browser default, which is `strict-origin-when-cross-origin` in current browsers. Skips if the response headers are unavailable.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { pass, notice, unverified }) => {
    const header = readDocumentHeader(payload, 'Referrer-Policy');
    if (header.state === 'unavailable') {
      return unverified('Referrer-Policy check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    const value = headerValue(header);
    const applied = value === null ? undefined : appliedReferrerPolicy(value);
    if (applied !== undefined && ACCEPTED_POLICIES.has(applied)) {
      return pass(`Referrer-Policy is set to "${value}".`);
    }
    const isMissing = value === null || value === '';
    return notice({
      title: isMissing
        ? 'Referrer-Policy header is not set.'
        : `Referrer-Policy "${value}" is not a recommended value.`,
      detail: isMissing
        ? 'Without the header, current browsers apply strict-origin-when-cross-origin, but checkout then depends on that default, and a referrer policy set elsewhere on the page can widen it.'
        : 'An overly permissive referrer policy can leak checkout URL data to third-party origins.',
      remediation: 'Add a Referrer-Policy header set to strict-origin-when-cross-origin.',
      docsUrl: OWASP_SECURE_HEADERS_URL,
    });
  },
});
