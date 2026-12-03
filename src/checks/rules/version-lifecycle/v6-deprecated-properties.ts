import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  canVerifyAbsence,
  describeDeprecated,
  findDeprecated,
  UPGRADE_DOCS_URL,
  type DeprecatedItem,
} from './shared.js';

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
      'Move it into your Drop-in configuration; Adyen Web v6 ignores it on AdyenCheckout.',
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
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, unverified, warn }) => {
    const found = findDeprecated(payload, DEPRECATED_PROPERTIES);
    if (found.length === 0) {
      return canVerifyAbsence(payload, DEPRECATED_PROPERTIES)
        ? pass('No deprecated configuration properties detected.')
        : unverified(
            'v6 deprecated properties check skipped.',
            SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
          );
    }

    const { names, detail } = describeDeprecated(found);
    return warn({
      title: `Deprecated v6 ${found.length === 1 ? 'configuration property' : 'configuration properties'} detected: ${names}.`,
      detail,
      remediation:
        'Remove or migrate the deprecated properties listed above. See the Adyen v6 upgrade guide for details.',
      docsUrl: UPGRADE_DOCS_URL,
    });
  },
});
