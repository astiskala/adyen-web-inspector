import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { headerValue } from './shared.js';

/**
Chromium reads only the first comma-separated value of X-Content-Type-Options.
*/
const NOSNIFF_FIRST_VALUE = /^\s*nosniff\s*(?:,|$)/i;

export const securityXContentType = defineCheck({
  id: 'security-x-content-type',
  category: 'security',
  description: [
    'Gives a low-impact notice if the first `X-Content-Type-Options` value is not `nosniff` (case-insensitive), including when the header is absent. Skips if headers are unavailable.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { pass, notice, skip }) => {
    const header = readDocumentHeader(payload, 'X-Content-Type-Options');
    if (header.state === 'unavailable') {
      return skip('X-Content-Type-Options check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    return NOSNIFF_FIRST_VALUE.test(headerValue(header) ?? '')
      ? pass('X-Content-Type-Options: nosniff is set.')
      : notice({
          title: 'X-Content-Type-Options: nosniff is not set.',
          detail:
            'Without nosniff, browsers may MIME-sniff responses and execute files as unexpected content types.',
          remediation: 'Add an X-Content-Type-Options: nosniff header.',
          docsUrl: 'https://owasp.org/www-project-secure-headers/#x-content-type-options',
        });
  },
});
