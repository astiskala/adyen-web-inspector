import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  readCallback,
} from './shared.js';

export const callbackOnPaymentCompleted = defineCheck({
  id: 'callback-on-payment-completed',
  category: 'callbacks',
  description: [
    "Fails in Sessions and warns otherwise when the success handler is verifiably absent. Component-only registration gives a low-impact notice; unverified registration skips. The handler updates shopper-facing UI, not the server's source of truth for fulfillment.",
  ],
  outcomes: {
    pass: true,
    notice: 'low',
    warn: { impact: 'medium', certainty: 'confirmed' },
    fail: true,
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, fail, unverified, warn } = context;
    const evidence = readCallback(payload, 'onPaymentCompleted');
    if (isConfigMissing(evidence)) {
      return unverified(
        'onPaymentCompleted check skipped.',
        SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
      );
    }

    const flow = attributes.flow.value === 'sessions' ? 'sessions' : 'advanced';
    const documentationUrl = callbackDocumentationUrl(attributes, flow);
    if (evidence.state === 'present') {
      return callbackPresent(
        'onPaymentCompleted',
        evidence.value,
        { presentTitle: 'onPaymentCompleted callback is present.', documentationUrl },
        context
      );
    }
    if (evidence.state === 'unobserved') {
      return callbackAbsenceUnverified('onPaymentCompleted', context);
    }

    // In Sessions, Adyen Web reports the payment outcome only through this callback.
    return flow === 'sessions'
      ? fail({
          title: 'onPaymentCompleted callback is missing.',
          detail:
            'For Sessions flow, onPaymentCompleted provides the immediate browser-side authorized outcome for shopper-facing UI. Use webhooks as the source of truth for business logic.',
          remediation:
            'Add an onPaymentCompleted handler to present the shopper-facing outcome. Do not use this client-side callback as the sole trigger for fulfillment; accept Adyen webhooks on your server.',
          docsUrl: documentationUrl,
        })
      : warn({
          title: 'onPaymentCompleted callback is missing.',
          detail:
            'Without onPaymentCompleted, your page gets no signal to show confirmation or next-step UI after a successful payment. Use webhooks as the source of truth for business logic.',
          remediation:
            'Add an onPaymentCompleted handler to update the shopper-facing UI when a payment is authorized. Keep server-side business logic driven by Adyen webhooks.',
          docsUrl: documentationUrl,
        });
  },
});
