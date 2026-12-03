import { defineCheck } from '../../define-check.js';
import { runAdvancedRequiredCallback } from './shared.js';

export const callbackOnAdditionalDetails = defineCheck({
  id: 'callback-on-additional-details',
  category: 'callbacks',
  description: [
    'Fails when this handler is verifiably absent outside Sessions. It handles follow-up data for actions such as 3DS. Component-only registration warns; Sessions or unverified registration skips.',
  ],
  outcomes: { pass: true, warn: 'medium', fail: true, skip: true },
  run: (payload, context) =>
    runAdvancedRequiredCallback(
      payload,
      {
        key: 'onAdditionalDetails',
        presentTitle: 'onAdditionalDetails callback is present.',
        missingTitle: 'onAdditionalDetails callback is missing.',
        missingDetail:
          'Without onAdditionalDetails, 3DS and other follow-up actions cannot complete correctly.',
        remediation:
          'Add an onAdditionalDetails handler to your AdyenCheckout configuration. This callback fires when follow-up data is needed (such as after 3DS authentication).',
      },
      context
    ),
});
