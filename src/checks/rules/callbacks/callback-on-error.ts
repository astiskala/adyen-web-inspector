import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  readCallback,
} from './shared.js';

export const callbackOnError = defineCheck({
  id: 'callback-on-error',
  category: 'callbacks',
  description: [
    'Warns when the technical error handler is verifiably absent. Adyen documents `onError` as optional, so this is a best-practice gap, not a failure. Component-only registration gives a low-impact notice, and unverified registration skips.',
  ],
  outcomes: {
    pass: true,
    notice: 'low',
    warn: { impact: 'medium', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, warn, unverified } = context;
    const evidence = readCallback(payload, 'onError');
    if (isConfigMissing(evidence)) {
      return unverified('onError check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    const documentationUrl = callbackDocumentationUrl(
      attributes,
      attributes.flow.value === 'sessions' ? 'sessions' : 'advanced'
    );
    if (evidence.state === 'present') {
      return callbackPresent(
        'onError',
        evidence.value,
        { presentTitle: 'onError callback is present.', documentationUrl },
        context
      );
    }
    return evidence.state === 'unobserved'
      ? callbackAbsenceUnverified('onError', context)
      : warn({
          title: 'onError callback is missing.',
          detail:
            'Without onError, technical checkout failures can fail silently and block shopper recovery.',
          remediation:
            'Add an onError handler to your AdyenCheckout configuration to catch and respond to technical errors during the checkout lifecycle.',
          docsUrl: documentationUrl,
        });
  },
});
