import { defineCheck } from '../../define-check.js';
import { runOutcomeCallback } from './shared.js';

export const callbackOnPaymentCompleted = defineCheck({
  id: 'callback-on-payment-completed',
  category: 'callbacks',
  description: [
    "A verified missing success handler fails in Sessions and warns otherwise. Component-only registration warns; unverified registration skips. The handler updates shopper-facing UI, not the server's source of truth for fulfilment.",
  ],
  outcomes: { pass: true, warn: 'medium', fail: true, skip: true },
  run: (payload, context) =>
    runOutcomeCallback(
      payload,
      {
        key: 'onPaymentCompleted',
        presentTitle: 'onPaymentCompleted callback is present.',
        missingTitle: 'onPaymentCompleted callback is not set.',
        sessions: {
          detail:
            'For Sessions flow, onPaymentCompleted provides the immediate browser-side authorised outcome for shopper-facing UI. Use webhooks as the source of truth for business logic.',
          remediation:
            'Add an onPaymentCompleted handler to present the shopper-facing outcome. Do not use this client-side callback as the sole trigger for fulfilment; accept Adyen webhooks on your server.',
        },
        advanced: {
          detail:
            'Without onPaymentCompleted, the browser may not show confirmation or next-step UI after a successful payment. Use webhooks as the source of truth for business logic.',
          remediation:
            'Add an onPaymentCompleted handler to update the shopper-facing UI when a payment is authorised. Keep server-side business logic driven by Adyen webhooks.',
        },
      },
      context
    ),
});
