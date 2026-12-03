import { defineCheck } from '../../define-check.js';
import { callbackDocumentationUrl, runAdvancedRequiredCallback, sessionSignals } from './shared.js';

export const callbackOnSubmit = defineCheck({
  id: 'callback-on-submit',
  category: 'callbacks',
  description: [
    "Fails when `onSubmit` is verifiably absent outside Sessions. Warns if it is registered only on a component, or if session signals are also present: in that case `onSubmit` replaces the session's `/payments` handling. Skips for Sessions or when registration cannot be verified.",
  ],
  outcomes: { pass: true, warn: 'medium', fail: true, skip: true },
  run: (payload, context) => {
    const { flow } = context.attributes;
    if (flow.value === 'advanced' && sessionSignals(flow.signals).length > 0) {
      return context.warn({
        title: 'onSubmit overrides the Sessions flow.',
        detail:
          "A session was detected, but Adyen Web calls onSubmit instead of making the session's /payments request whenever onSubmit is set, so payments follow the Advanced flow and the session does not handle them.",
        remediation:
          'Choose one flow: remove onSubmit so the session makes payments, or stop creating a session and implement the Advanced flow, including onAdditionalDetails.',
        docsUrl: callbackDocumentationUrl(context.attributes, 'sessions'),
      });
    }
    return runAdvancedRequiredCallback(
      payload,
      {
        key: 'onSubmit',
        presentTitle: 'onSubmit callback is present.',
        missingTitle: 'onSubmit callback is missing.',
        missingDetail: 'Advanced flow requires handling onSubmit to call your /payments endpoint.',
        remediation:
          "Add an onSubmit handler to your AdyenCheckout configuration. When the shopper submits payment details, forward the payment state to your server's /payments endpoint and then call actions.resolve() with the result or actions.reject() if the request fails.",
      },
      context
    );
  },
});
