import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue } from './shared.js';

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
    'Gives a low-impact notice if the last valid `Referrer-Policy` token is missing or not one of `strict-origin-when-cross-origin`, `strict-origin`, `no-referrer`, or `same-origin`. Skips if the response headers are unavailable.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { pass, notice, skip }) => {
    const header = readDocumentHeader(payload, 'Referrer-Policy');
    if (header.state === 'unavailable') {
      return skip('Referrer-Policy check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    const value = headerValue(header);
    const applied = value === null ? undefined : appliedReferrerPolicy(value);
    if (applied !== undefined && ACCEPTED_POLICIES.has(applied)) {
      return pass(`Referrer-Policy is set to "${value}".`);
    }
    return notice({
      title:
        value === null || value === ''
          ? 'Referrer-Policy header is not set.'
          : `Referrer-Policy is "${value}". Consider using the recommended value.`,
      detail:
        'A missing or overly permissive referrer policy can leak checkout URL data to third-party origins.',
      remediation: 'Add a Referrer-Policy header set to strict-origin-when-cross-origin.',
      docsUrl: 'https://owasp.org/www-project-secure-headers/#referrer-policy',
    });
  },
});
