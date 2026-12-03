import { hasCardCheckout } from '../../../shared/checkout-signals.js';
import { meetsMinimumVersion } from '../../../shared/version-utilities.js';
import { defineCheck } from '../../define-check.js';

const MINIMUM_VERSION = '6.16.0';
const SKIPPED = 'Adyen Uplift co-badged card version check skipped.';

export const upliftCobadgedVersion = defineCheck({
  id: 'uplift-cobadged-version',
  category: 'version-lifecycle',
  description: [
    'Warns for versions earlier than v6.16.0 for active Drop-in or Components with evidence of card checkout (such as a card form, secured fields, or analytics). No card evidence is required for Drop-in. The scan cannot tell whether the integration uses Adyen Uplift, so this is a warning, not a failure. Skips when the check does not apply or the minimum cannot be evaluated. This is one browser-visible Adyen Uplift requirement, not an Uplift certification.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { attributes, warn, pass, skip, unverified }) => {
    const flavor = attributes.flavor.value;
    if (!attributes.checkoutActivity || (flavor !== 'Drop-in' && flavor !== 'Components')) {
      return unverified(SKIPPED, 'No active Drop-in or Components checkout was verified.');
    }

    // Drop-in renders only the selected method and offers whatever /paymentMethods returns, which
    // usually includes cards, so it is assessed without card evidence.
    if (flavor === 'Components' && !hasCardCheckout(payload)) {
      return skip(
        SKIPPED,
        'No card form was detected in this Components checkout, so the co-badged card requirement does not apply.'
      );
    }

    const requirement = meetsMinimumVersion(payload.versionInfo.detected, MINIMUM_VERSION);
    if (requirement === 'unknown') {
      return unverified(SKIPPED, 'Cannot determine the current SDK version.');
    }

    return requirement === 'unmet'
      ? warn({
          title: 'SDK version does not support the Adyen Uplift co-badged card requirement.',
          detail:
            'The Adyen Uplift Optimize module requires co-badged card support, which needs Web Drop-in or Components v6.16.0 or later.',
          remediation:
            'Update Adyen Web to v6.16.0 or later. Adyen recommends v6.18.1 or later for the documented co-badged card capability.',
          docsUrl: 'https://docs.adyen.com/uplift/uplift-requirements/',
        })
      : pass('SDK version supports the Adyen Uplift co-badged card requirement.');
  },
});
