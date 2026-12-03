import { defineCheck } from '../../define-check.js';
import { runOutcomeCallback } from './shared.js';

export const callbackOnPaymentFailed = defineCheck({
  id: 'callback-on-payment-failed',
  category: 'callbacks',
  description: [
    'A verified missing failure handler fails in Sessions and warns otherwise. Component-only registration warns; unverified registration skips. This is about shopper-facing handling of failed payments, not how your server reconciles them.',
  ],
  outcomes: { pass: true, warn: 'medium', fail: true, skip: true },
  run: (payload, context) =>
    runOutcomeCallback(
      payload,
      {
        key: 'onPaymentFailed',
        presentTitle: 'onPaymentFailed callback is present.',
        missingTitle: 'onPaymentFailed callback is not set.',
        sessions: {
          detail: 'For Sessions flow, onPaymentFailed handles refused and error payment outcomes.',
          remediation:
            'Add an onPaymentFailed handler to your AdyenCheckout configuration. For Sessions flow, this callback fires when a payment is refused or encounters an error.',
        },
        advanced: {
          detail:
            'Without onPaymentFailed, refused or errored payments can end without clear shopper recovery handling.',
          remediation:
            'Add an onPaymentFailed handler to receive notification when a payment is refused.',
        },
      },
      context
    ),
});
