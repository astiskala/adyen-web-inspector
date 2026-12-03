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
    'Fails when this handler is verifiably absent outside Sessions. It handles follow-up data for actions such as 3DS. Component-only registration warns; Sessions or unverified registration skips.',
  ],
  outcomes: { pass: true, warn: 'medium', fail: true, skip: true },
  run: (payload, context) => {
    const { attributes, fail, skip } = context;
    const evidence = readCallback(payload, 'onAdditionalDetails');
    if (isConfigMissing(evidence)) {
      return skip('onAdditionalDetails check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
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
            'Without onAdditionalDetails, 3DS and other follow-up actions cannot complete correctly.',
          remediation:
            'Add an onAdditionalDetails handler to your AdyenCheckout configuration. This callback fires when follow-up data is needed (such as after 3DS authentication).',
          docsUrl: documentationUrl,
        });
  },
});
