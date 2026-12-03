import { DEPRECATED_CALLBACK_KEYS } from '../../../shared/checkout-config-schema.js';
import { defineCheck } from '../../define-check.js';
import { runDeprecationCheck, type DeprecatedItem } from './shared.js';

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
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, context) =>
    runDeprecationCheck(
      payload,
      {
        items: DEPRECATED_CALLBACKS,
        skipTitle: 'v6 deprecated callbacks check skipped.',
        passTitle: 'No deprecated event handlers detected.',
        singular: 'event handler',
        plural: 'event handlers',
        remediation:
          'Remove or rename the deprecated event handlers listed above. See the Adyen v6 upgrade guide for details.',
      },
      context
    ),
});
