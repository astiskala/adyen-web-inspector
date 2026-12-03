import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  readCallback,
} from './shared.js';

export const callbackOnPaymentFailed = defineCheck({
  id: 'callback-on-payment-failed',
  category: 'callbacks',
  description: [
    'Fails in Sessions and warns otherwise when the failure handler is verifiably absent. Component-only registration gives a low-impact notice; unverified registration skips. This is about shopper-facing handling of failed payments, not how your server reconciles them.',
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
    const evidence = readCallback(payload, 'onPaymentFailed');
    if (isConfigMissing(evidence)) {
      return unverified(
        'onPaymentFailed check skipped.',
        SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
      );
    }

    const flow = attributes.flow.value === 'sessions' ? 'sessions' : 'advanced';
    const documentationUrl = callbackDocumentationUrl(attributes, flow);
    if (evidence.state === 'present') {
      return callbackPresent(
        'onPaymentFailed',
        evidence.value,
        { presentTitle: 'onPaymentFailed callback is present.', documentationUrl },
        context
      );
    }
    if (evidence.state === 'unobserved') {
      return callbackAbsenceUnverified('onPaymentFailed', context);
    }

    // In Sessions, Adyen Web reports the payment outcome only through this callback.
    return flow === 'sessions'
      ? fail({
          title: 'onPaymentFailed callback is missing.',
          detail: 'For Sessions flow, onPaymentFailed handles refused and error payment outcomes.',
          remediation:
            'Add an onPaymentFailed handler to your AdyenCheckout configuration to show the shopper that the payment was refused, canceled, or failed.',
          docsUrl: documentationUrl,
        })
      : warn({
          title: 'onPaymentFailed callback is missing.',
          detail:
            'Without onPaymentFailed, refused or errored payments can end without clear shopper recovery handling.',
          remediation:
            'Add an onPaymentFailed handler to your AdyenCheckout configuration to show the shopper that the payment was refused, canceled, or failed.',
          docsUrl: documentationUrl,
        });
  },
});
