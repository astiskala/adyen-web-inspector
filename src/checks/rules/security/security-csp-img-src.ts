import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import {
  ADYEN_WEB_ENVIRONMENT_UNKNOWN,
  blockedAdyenWebRequests,
  describeRequests,
  PCI_EXTERNAL_SOURCES_DOCS_URL,
  skipUnenforced,
} from './shared.js';

const SKIPPED = 'CSP img-src check skipped.';

export const securityCspImgSource = defineCheck({
  id: 'security-csp-img-src',
  category: 'security',
  description: [
    "Warns at low impact if the checkout environment's CDN payment-method logos are blocked by any enforced `img-src` (or its `default-src` fallback). Skips without an enforced policy or a usable environment.",
  ],
  outcomes: { pass: true, warn: { impact: 'low', certainty: 'confirmed' }, skip: true },
  run: (payload, context) => {
    const { attributes, pass, unverified, warn } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') return skipUnenforced(policy, SKIPPED, context);

    const blocked = blockedAdyenWebRequests('img-src', policy, payload, attributes);
    if (blocked === null) return unverified(SKIPPED, ADYEN_WEB_ENVIRONMENT_UNKNOWN);
    return blocked.length === 0
      ? pass('CSP img-src allows Adyen payment method logos.')
      : warn({
          title: 'CSP img-src can block Adyen payment method logos.',
          detail: `The policy does not allow ${describeRequests(blocked)}. Adyen Web loads payment method and card brand logos from this origin, so blocked images leave empty icons in checkout.`,
          remediation:
            'Allow the Adyen CDN origin in img-src (or default-src when img-src is not set). Adyen recommends img-src *.',
          docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
        });
  },
});
