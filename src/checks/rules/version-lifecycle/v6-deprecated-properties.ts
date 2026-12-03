import { defineCheck } from '../../define-check.js';
import { runDeprecationCheck, type DeprecatedItem } from './shared.js';

const DEPRECATED_PROPERTIES: readonly DeprecatedItem[] = [
  {
    key: 'setStatusAutomatically',
    label: 'setStatusAutomatically',
    remediation: 'Remove it; use disableFinalAnimation: true instead.',
  },
  {
    key: 'installmentOptions',
    label: 'installmentOptions (global)',
    remediation: 'Move it into your Card component configuration.',
  },
  {
    key: 'paymentMethodsConfigurationOnCheckout',
    label: 'paymentMethodsConfiguration on AdyenCheckout',
    remediation:
      'Move it into your Dropin configuration; Adyen Web v6 ignores it on AdyenCheckout.',
  },
  {
    key: 'showBrandsUnderCardNumber',
    label: 'showBrandsUnderCardNumber',
    remediation: 'Remove it; this property is no longer used.',
  },
  {
    key: 'showFormInstruction',
    label: 'showFormInstruction',
    remediation: 'Remove it; this property is no longer used.',
  },
];

export const v6DeprecatedProperties = defineCheck({
  id: 'v6-deprecated-properties',
  category: 'version-lifecycle',
  description: [
    'Warns when observed options set `setStatusAutomatically`, `showBrandsUnderCardNumber`, or `showFormInstruction`. It also flags `installmentOptions` or `paymentMethodsConfiguration` on AdyenCheckout; use Card or Drop-in configuration, respectively. It does not flag supported component placements. Skips without usable config evidence.',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, context) =>
    runDeprecationCheck(
      payload,
      {
        items: DEPRECATED_PROPERTIES,
        skipTitle: 'v6 deprecated properties check skipped.',
        passTitle: 'No deprecated configuration properties detected.',
        singular: 'configuration property',
        plural: 'configuration properties',
        remediation:
          'Remove or migrate the deprecated properties listed above. See the Adyen v6 upgrade guide for details.',
      },
      context
    ),
});
