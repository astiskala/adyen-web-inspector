import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Key-environment mismatch check skipped.';

export const environmentKeyMismatch = defineCheck({
  id: 'env-key-mismatch',
  category: 'environment',
  description: [
    'Fails if the client key prefix disagrees with the configured `environment` on whether it is test or live; Adyen Web then throws when checkout is created. Without a configured environment it compares the prefix with observed Adyen API traffic. Skips if the key was not observed, its environment is not recognized, or neither environment is known.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (payload, { attributes, unverified, fail, pass }) => {
    if (readCheckoutField(payload, 'clientKey').state !== 'present') {
      return unverified(SKIPPED, 'Client key not detected.');
    }

    const { clientKey: fromKey, network, value, source } = attributes.environment;
    const configured = source === 'config' ? value : null;
    const environment = configured ?? network;
    if (fromKey === null || environment === null) {
      return unverified(SKIPPED, 'Unable to determine environment.');
    }

    return (fromKey === 'test') === (environment === 'test')
      ? pass('Client key prefix matches the environment.')
      : fail({
          title: `Client key prefix (${fromKey}) does not match the ${configured === null ? 'API endpoint' : 'configured'} environment (${environment}).`,
          observed: `Client key prefix ${fromKey}; ${configured === null ? 'Adyen API traffic' : 'configured environment'} ${environment}`,
          detail: `Adyen Web does not initialize with a ${fromKey} client key against the ${environment} environment: creating checkout throws an implementation error, so no payment form renders.`,
          remediation:
            'Use a client key from the same environment as your checkout configuration: test client keys (prefixed with test_) only against Adyen test endpoints, and live client keys (prefixed with live_) only against live endpoints.',
          docsUrl: 'https://docs.adyen.com/development-resources/client-side-authentication/',
        });
  },
});
