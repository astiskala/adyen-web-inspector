import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  readCallback,
  SESSIONS_FLOW_SKIP_REASON,
} from './shared.js';

export const callbackOnAdditionalDetails = defineCheck({
  id: 'callback-on-additional-details',
  category: 'callbacks',
  description: [
    'Fails when this handler is verifiably absent outside Sessions. It handles follow-up data for actions such as 3D Secure. Component-only registration gives a low-impact notice; Sessions or unverified registration skips.',
  ],
  outcomes: { pass: true, notice: 'low', fail: true, skip: true },
  run: (payload, context) => {
    const { attributes, fail, skip, unverified } = context;
    const evidence = readCallback(payload, 'onAdditionalDetails');
    if (isConfigMissing(evidence)) {
      return unverified(
        'onAdditionalDetails check skipped.',
        SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
      );
    }
    if (attributes.flow.value === 'sessions') {
      return skip('onAdditionalDetails check skipped.', SESSIONS_FLOW_SKIP_REASON);
    }

    const documentationUrl = callbackDocumentationUrl(attributes, 'advanced');
    if (evidence.state === 'present') {
      return callbackPresent(
        'onAdditionalDetails',
        evidence.value,
        { presentTitle: 'onAdditionalDetails callback is present.', documentationUrl },
        context
      );
    }
    return evidence.state === 'unobserved'
      ? callbackAbsenceUnverified('onAdditionalDetails', context)
      : fail({
          title: 'onAdditionalDetails callback is missing.',
          detail:
            'Without onAdditionalDetails, 3D Secure and other follow-up actions cannot complete correctly.',
          remediation:
            'Add an onAdditionalDetails handler to your AdyenCheckout configuration. Adyen Web calls it when a payment needs follow-up data, such as after 3D Secure authentication.',
          docsUrl: documentationUrl,
        });
  },
});
