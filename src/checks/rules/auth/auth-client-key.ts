import { ORIGIN_KEY_PREFIX } from '../../../shared/constants.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

export const authClientKey = defineCheck({
  id: 'auth-client-key',
  category: 'auth',
  description: [
    'Warns if the observed key begins with `pub.v2.`, which identifies a deprecated origin key. Skips if no key is observed. Passing this check does not verify that the client key works; see [`auth-client-key-rejected`](#auth-client-key-rejected).',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, unverified, warn }) => {
    const evidence = readCheckoutField(payload, 'clientKey');
    if (evidence.state !== 'present') {
      return unverified('Client key check skipped.', 'Client key not detected.');
    }

    const clientKey = evidence.value;
    return clientKey.startsWith(ORIGIN_KEY_PREFIX)
      ? warn({
          title: 'Origin key detected instead of a client key.',
          detail: `The value "${clientKey.slice(0, 12)}…" starts with "pub.v2.", which identifies an origin key. Origin keys are deprecated, and card type detection through BIN lookup is not available with an origin key.`,
          remediation:
            'In your Customer Area, go to Developers > API credentials, select your API credential, and generate a client key. Then replace the origin key in your checkout configuration with the client key.',
          docsUrl:
            'https://docs.adyen.com/development-resources/client-side-authentication/migrate-from-origin-key-to-client-key/',
        })
      : pass('Client key (not an origin key) is in use.');
  },
});
