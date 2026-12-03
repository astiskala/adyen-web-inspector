import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  readCallback,
  SESSIONS_FLOW_SKIP_REASON,
  sessionSignals,
} from './shared.js';

export const callbackOnSubmit = defineCheck({
  id: 'callback-on-submit',
  category: 'callbacks',
  description: [
    "Fails when `onSubmit` is verifiably absent outside Sessions. Gives a low-impact notice if session signals are also present: `onSubmit` then replaces the session's `/payments` request, which Adyen documents for additional use cases such as updating the amount, and your server must make the request. Gives the same notice level if it is registered only on a component. Skips for Sessions or when registration cannot be verified.",
  ],
  outcomes: { pass: true, notice: 'low', fail: true, skip: true },
  run: (payload, context) => {
    const { attributes, fail, skip, unverified, notice } = context;
    const { flow } = attributes;
    if (flow.value === 'advanced' && sessionSignals(flow.signals).length > 0) {
      return notice({
        title: 'onSubmit makes payments for a session.',
        detail:
          "A session was detected and onSubmit is also set. Adyen Web then calls onSubmit instead of making the session's /payments request. Adyen documents this for additional use cases, such as updating the payment amount after checkout renders; your server then makes the /payments request, and onAdditionalDetails makes the /payments/details request.",
        remediation:
          'If this is intended, confirm that onSubmit and onAdditionalDetails call your server. Otherwise remove onSubmit so that the session makes payments.',
        docsUrl: callbackDocumentationUrl(attributes, 'sessions'),
      });
    }

    const evidence = readCallback(payload, 'onSubmit');
    if (isConfigMissing(evidence)) {
      return unverified('onSubmit check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (flow.value === 'sessions') {
      return skip('onSubmit check skipped.', SESSIONS_FLOW_SKIP_REASON);
    }

    const documentationUrl = callbackDocumentationUrl(attributes, 'advanced');
    if (evidence.state === 'present') {
      return callbackPresent(
        'onSubmit',
        evidence.value,
        { presentTitle: 'onSubmit callback is present.', documentationUrl },
        context
      );
    }
    return evidence.state === 'unobserved'
      ? callbackAbsenceUnverified('onSubmit', context)
      : fail({
          title: 'onSubmit callback is missing.',
          detail: 'Advanced flow requires handling onSubmit to call your /payments endpoint.',
          remediation:
            "Add an onSubmit handler to your AdyenCheckout configuration. When the shopper submits payment details, forward the payment state to your server's /payments endpoint and then call actions.resolve() with the result or actions.reject() if the request fails.",
          docsUrl: documentationUrl,
        });
  },
});
