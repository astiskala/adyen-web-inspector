import { DEPRECATED_CALLBACK_KEYS } from '../../../shared/checkout-config-schema.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  canVerifyAbsence,
  describeDeprecated,
  findDeprecated,
  UPGRADE_DOCS_URL,
  type DeprecatedItem,
} from './shared.js';

const GUIDANCE: Record<(typeof DEPRECATED_CALLBACK_KEYS)[number], Omit<DeprecatedItem, 'key'>> = {
  onValid: {
    label: 'onValid',
    remediation: 'Remove it; this event listener is no longer used.',
  },
  onOrderCreated: {
    label: 'onOrderCreated',
    remediation: 'Rename to onOrderUpdated.',
  },
  onShippingChange: {
    label: 'onShippingChange (PayPal)',
    remediation: 'Replace with onShippingAddressChange() and onShippingOptionsChange().',
  },
  onShopperDetails: {
    label: 'onShopperDetails (PayPal)',
    remediation:
      'Rename to onAuthorized({authorizedEvent, billingAddress, deliveryAddress}, actions).',
  },
};

const DEPRECATED_CALLBACKS: readonly DeprecatedItem[] = DEPRECATED_CALLBACK_KEYS.map((key) => ({
  key,
  ...GUIDANCE[key],
}));

export const v6DeprecatedCallbacks = defineCheck({
  id: 'v6-deprecated-callbacks',
  category: 'version-lifecycle',
  description: [
    'Warns on observed `onValid`, `onOrderCreated`, `onShippingChange`, or `onShopperDetails` handlers. The finding lists which ones it saw and their replacements where applicable. Skips without usable config evidence.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, unverified, warn }) => {
    const found = findDeprecated(payload, DEPRECATED_CALLBACKS);
    if (found.length === 0) {
      return canVerifyAbsence(payload, DEPRECATED_CALLBACKS)
        ? pass('No deprecated event handlers detected.')
        : unverified(
            'v6 deprecated callbacks check skipped.',
            SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
          );
    }

    const { names, detail } = describeDeprecated(found);
    return warn({
      title: `Deprecated v6 ${found.length === 1 ? 'event handler' : 'event handlers'} detected: ${names}.`,
      detail,
      remediation:
        'Remove or rename the deprecated event handlers listed above. See the Adyen v6 upgrade guide for details.',
      docsUrl: UPGRADE_DOCS_URL,
    });
  },
});
