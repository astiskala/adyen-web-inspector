import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import {
  ADYEN_WEB_ENVIRONMENT_UNKNOWN,
  blockedAdyenWebRequests,
  PCI_EXTERNAL_SOURCES_DOCS_URL,
  skipUnenforced,
} from './shared.js';

const SKIPPED = 'CSP connect-src check skipped.';

export const securityCspConnectSource = defineCheck({
  id: 'security-csp-connect-src',
  category: 'security',
  description: [
    'Warns at high impact if any enforced `connect-src` (or its `default-src` fallback) blocks an Adyen Web request needed for the configured environment. It checks API, analytics, and applicable translations against specific URLs, so permitting only the Sessions path can still block another operation such as a BIN lookup. Skips without an enforced policy or a usable environment.',
  ],
  outcomes: { pass: true, warn: 'high', skip: true },
  run: (payload, context) => {
    const { attributes, pass, skip, warn } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') return skipUnenforced(policy, SKIPPED, context);

    const blocked = blockedAdyenWebRequests('connect-src', policy, payload, attributes);
    if (blocked === null) return skip(SKIPPED, ADYEN_WEB_ENVIRONMENT_UNKNOWN);
    return blocked.length === 0
      ? pass('CSP connect-src allows the Adyen Web endpoints for this environment.')
      : warn({
          title: 'CSP connect-src can block Adyen Web requests.',
          detail: `The policy does not allow ${blocked.join(', ')}. Adyen Web calls these origins for Sessions, card BIN lookups, checkout attempt IDs, and localized text.`,
          remediation:
            'Allow the listed Adyen origins in connect-src (or default-src when connect-src is not set). Adyen recommends connect-src * because some payment methods also call their own domains.',
          docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
        });
  },
});
