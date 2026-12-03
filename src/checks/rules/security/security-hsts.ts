import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue, isLiveEnvironment, OWASP_SECURE_HEADERS_URL } from './shared.js';

const SKIPPED = 'HSTS check skipped.';

export const securityHsts = defineCheck({
  id: 'security-hsts',
  category: 'security',
  description: [
    "Gives a low-impact notice if a live checkout's response has no nonempty `Strict-Transport-Security` header. This is a presence check, not a check of the header's directives. Skips outside live and if headers are unavailable.",
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { attributes, pass, notice, skip, unverified }) => {
    if (!isLiveEnvironment(attributes)) {
      return skip(SKIPPED, 'Not required for test environment.');
    }
    const header = readDocumentHeader(payload, 'Strict-Transport-Security');
    if (header.state === 'unavailable') {
      return unverified(SKIPPED, SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    const value = headerValue(header);
    return value === null || value === ''
      ? notice({
          title: 'HSTS header is missing on a live environment.',
          detail:
            'Without HSTS, browsers can be downgraded to HTTP on later visits, exposing checkout traffic.',
          remediation: 'Add a Strict-Transport-Security header to your live checkout page.',
          docsUrl: OWASP_SECURE_HEADERS_URL,
        })
      : pass('HSTS header is present.');
  },
});
