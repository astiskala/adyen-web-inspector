import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Key-environment mismatch check skipped.';

export const environmentKeyMismatch = defineCheck({
  id: 'env-key-mismatch',
  category: 'environment',
  description: [
    'Fails if the client key prefix and observed Adyen API traffic disagree on test vs. live. Skips if the key was not observed, its environment is not recognised, or the API environment is unknown.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (payload, { attributes, skip, fail, pass }) => {
    if (readCheckoutField(payload, 'clientKey').state !== 'present') {
      return skip(SKIPPED, 'Client key not detected.');
    }

    const { clientKey: fromKey, network: fromRequests } = attributes.environment;
    if (fromKey === null || fromRequests === null) {
      return skip(SKIPPED, 'Unable to determine environment.');
    }

    return (fromKey === 'test') === (fromRequests === 'test')
      ? pass('Client key prefix matches the API environment.')
      : fail({
          title: `Client key prefix (${fromKey}) does not match API endpoint environment (${fromRequests}).`,
          detail: `Using a ${fromKey} client key against a ${fromRequests} endpoint will cause authentication errors.`,
          remediation:
            'Ensure your client key prefix matches the environment your checkout is configured for. Test client keys (prefixed with test_) must only be used against Adyen test endpoints, and live client keys (prefixed with live_) must only be used against live endpoints. Mixing them causes authentication failures at payment time.',
          docsUrl: 'https://docs.adyen.com/development-resources/client-side-authentication/',
        });
  },
});
