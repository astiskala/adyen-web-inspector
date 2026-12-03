import { ORIGIN_KEY_PREFIX } from '../../../shared/constants.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

export const authClientKey = defineCheck({
  id: 'auth-client-key',
  category: 'auth',
  description: [
    'Warns if the observed key begins with `pub.v2.`, which identifies a deprecated origin key. Skips if no key is observed. Passing this check does not verify that the client key works; see [`auth-client-key-rejected`](#auth-client-key-rejected).',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, { pass, skip, warn }) => {
    const evidence = readCheckoutField(payload, 'clientKey');
    if (evidence.state !== 'present') {
      return skip('Client key check skipped.', 'Client key not detected.');
    }

    const clientKey = evidence.value;
    return clientKey.startsWith(ORIGIN_KEY_PREFIX)
      ? warn({
          title: 'Origin key detected. Migrate to a client key.',
          detail: `The value "${clientKey.slice(0, 12)}…" starts with "pub.v2." indicating an origin key. Origin keys are deprecated and will be deactivated; checkout will stop working without migrating to client keys.`,
          remediation:
            'Generate a client key in the Adyen Customer Area (Developers → API credentials → Client-side integration) and replace the origin key in your checkout configuration. Origin keys are deprecated and will eventually stop working.',
          docsUrl:
            'https://docs.adyen.com/development-resources/client-side-authentication/migrate-from-origin-key-to-client-key/',
        })
      : pass('Client key (not an origin key) is in use.');
  },
});
