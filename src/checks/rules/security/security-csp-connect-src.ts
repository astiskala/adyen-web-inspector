import { defineCheck } from '../../define-check.js';
import { runRequestCheck } from './shared.js';

export const securityCspConnectSource = defineCheck({
  id: 'security-csp-connect-src',
  category: 'security',
  description: [
    'Warns if any enforced `connect-src` (or its `default-src` fallback) would block an Adyen Web request needed for the configured environment. It checks API, analytics, and applicable translations against specific URLs, so permitting only the Sessions path can still block another operation such as a BIN lookup. Skips without an enforced policy or a usable environment.',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, context) =>
    runRequestCheck(
      'connect-src',
      {
        skipTitle: 'CSP connect-src check skipped.',
        passTitle: 'CSP connect-src allows the Adyen Web endpoints for this environment.',
        warnTitle: 'CSP connect-src may block Adyen Web requests.',
        warnConsequence:
          'Adyen Web calls these origins for Sessions, card BIN lookups, checkout attempt IDs, and localized text.',
        warnRemediation:
          'Allow the listed Adyen origins in connect-src (or default-src when connect-src is not set). Adyen recommends connect-src * because some payment methods also call their own domains.',
      },
      payload,
      context
    ),
});
