import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Analytics check skipped.';

export const sdkAnalytics = defineCheck({
  id: 'sdk-analytics',
  category: 'sdk-identity',
  description: [
    'Warns when an active Adyen checkout explicitly sets `analytics.enabled: false`. Initial SDK data can still be sent in v6; interaction and diagnostic events stop. Skips if the setting is only inferred or cannot be verified.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { sdkPresence, attributes, unverified, warn, pass }) => {
    if (!sdkPresence.detected || !attributes.checkoutActivity) {
      return unverified(SKIPPED, 'SDK not active on this page.');
    }

    const analytics = readCheckoutField(payload, 'analyticsEnabled');
    if (analytics.state === 'unobserved') {
      return unverified(
        SKIPPED,
        'Analytics setting cannot be verified in partial checkout configuration.'
      );
    }
    if (analytics.state === 'present' && analytics.source === 'inferred') {
      return unverified(SKIPPED, 'Analytics setting was only inferred.');
    }
    return analytics.state === 'present' && !analytics.value
      ? warn({
          title: 'Checkout analytics appear to be disabled.',
          detail:
            'Checkout configuration sets analytics.enabled to false. This suppresses the component interaction, log, and error events used to understand checkout behavior and diagnose payment issues. Adyen Web v6 still sends initial setup data (including version and build type) and integration flavor.',
          remediation:
            'Unless intentionally disabled under your data-collection policy, remove analytics.enabled: false to restore checkout interaction and diagnostic events. Analytics are enabled by default; disabling them does not stop the initial setup and integration-flavor requests.',
          docsUrl: 'https://docs.adyen.com/online-payments/analytics-and-data-tracking/',
        })
      : pass(
          'Checkout analytics are not explicitly disabled.',
          'analytics.enabled is not set to false in checkout configuration.'
        );
  },
});
