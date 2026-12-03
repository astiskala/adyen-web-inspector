import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue, isLiveEnvironment } from './shared.js';

const SKIPPED = 'HSTS check skipped.';

export const securityHsts = defineCheck({
  id: 'security-hsts',
  category: 'security',
  description: [
    "Gives a low-impact notice if a live checkout's response has no nonempty `Strict-Transport-Security` header. This is a presence check, not a check of the header's directives. Skips outside live and if headers are unavailable.",
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { attributes, pass, notice, skip }) => {
    if (!isLiveEnvironment(attributes)) {
      return skip(SKIPPED, 'Not required for test environment.');
    }
    const header = readDocumentHeader(payload, 'Strict-Transport-Security');
    if (header.state === 'unavailable') {
      return skip(SKIPPED, SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    const value = headerValue(header);
    return value === null || value === ''
      ? notice({
          title: 'HSTS header is missing on a live environment.',
          detail:
            'Without HSTS, browsers can be downgraded to HTTP on later visits, exposing checkout traffic.',
          remediation: 'Add a Strict-Transport-Security header to your live checkout page.',
          docsUrl: 'https://owasp.org/www-project-secure-headers/#strict-transport-security',
        })
      : pass('HSTS header is present.');
  },
});
