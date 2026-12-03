import { readAdyenEndpoint } from '../../../shared/adyen-endpoint.js';
import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import {
  ADYEN_WEB_ENVIRONMENT_UNKNOWN,
  blockedAdyenWebRequests,
  describeRequests,
  PCI_EXTERNAL_SOURCES_DOCS_URL,
  skipUnenforced,
} from './shared.js';

const SKIPPED = 'CSP connect-src check skipped.';

export const securityCspConnectSource = defineCheck({
  id: 'security-csp-connect-src',
  category: 'security',
  description: [
    'Warns at high impact if any enforced `connect-src` (or its `default-src` fallback) blocks an Adyen Web request needed for the configured environment. It checks API, analytics, and applicable translations against specific URLs, so permitting only the Sessions path can still block another operation such as a BIN lookup. Gives a low-impact notice when only checkout analytics is blocked, because payments still work. Skips without an enforced policy or a usable environment.',
  ],
  outcomes: {
    pass: true,
    notice: 'low',
    warn: { impact: 'high', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, pass, unverified, notice, warn } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') return skipUnenforced(policy, SKIPPED, context);

    const blocked = blockedAdyenWebRequests('connect-src', policy, payload, attributes);
    if (blocked === null) return unverified(SKIPPED, ADYEN_WEB_ENVIRONMENT_UNKNOWN);
    if (blocked.length === 0) {
      return pass('CSP connect-src allows the Adyen Web endpoints for this environment.');
    }
    if (blocked.every(({ url }) => readAdyenEndpoint(url)?.role === 'analytics')) {
      return notice({
        title: 'CSP connect-src blocks Adyen checkout analytics.',
        detail: `The policy does not allow ${describeRequests(blocked)}. Payments still work, but Adyen Web cannot get a checkout attempt ID, so it sends no checkout analytics.`,
        remediation:
          'Allow the listed Adyen analytics origin in connect-src (or default-src when connect-src is not set). Adyen recommends connect-src *.',
        docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
      });
    }
    return warn({
      title: 'CSP connect-src can block Adyen Web requests.',
      detail: `The policy does not allow ${describeRequests(blocked)}. Adyen Web calls these origins for Sessions, card BIN lookups, checkout attempt IDs, and localized text.`,
      remediation:
        'Allow the listed Adyen origins in connect-src (or default-src when connect-src is not set). Adyen recommends connect-src * because some payment methods also call their own domains.',
      docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
    });
  },
});
