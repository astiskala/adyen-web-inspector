import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue } from './shared.js';

const DISABLED_VALUES: ReadonlySet<string | null> = new Set([null, '', '0']);

export const securityXssProtection = defineCheck({
  id: 'security-xss-protection',
  category: 'security',
  description: [
    'Gives a low-impact notice if the legacy `X-XSS-Protection` header is nonempty and not `0`. Modern protections should not depend on this filter. Skips if headers are unavailable.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { pass, notice, skip }) => {
    const header = readDocumentHeader(payload, 'X-XSS-Protection');
    if (header.state === 'unavailable') {
      return skip('X-XSS-Protection check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    return DISABLED_VALUES.has(headerValue(header))
      ? pass('X-XSS-Protection is absent or disabled (correct).')
      : notice({
          title: 'X-XSS-Protection is set. This is not recommended for modern browsers.',
          detail:
            'Legacy X-XSS-Protection behavior is inconsistent and should not be relied on for XSS defense.',
          remediation: 'Remove the X-XSS-Protection header entirely, or set it to 0.',
          docsUrl: 'https://owasp.org/www-project-secure-headers/#x-xss-protection',
        });
  },
});
