import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import {
  callbackAbsenceUnverified,
  callbackDocumentationUrl,
  callbackPresent,
  isConfigMissing,
  makePaymentDocumentationUrl,
  readCallback,
} from './shared.js';

export const callbackBeforeSubmit = defineCheck({
  id: 'callback-before-submit',
  category: 'callbacks',
  description: [
    'Warns if `beforeSubmit` is registered in Advanced flow, where it does not run. Component-only registration gives a low-impact notice. A verified absence is informational because the callback is optional; unverified registration skips.',
  ],
  outcomes: {
    pass: true,
    info: true,
    notice: 'low',
    warn: { impact: 'medium', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, info, unverified, warn } = context;
    const evidence = readCallback(payload, 'beforeSubmit');
    if (isConfigMissing(evidence)) {
      return unverified('beforeSubmit check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (evidence.state === 'present' && attributes.flow.value === 'advanced') {
      return warn({
        title: 'beforeSubmit has no effect in the Advanced flow.',
        detail:
          'Adyen Web calls beforeSubmit only in the Sessions flow when onSubmit is not set. In the Advanced flow, payments go through onSubmit and beforeSubmit is never called.',
        remediation:
          'Move the logic from beforeSubmit into onSubmit, before you call your /payments endpoint, and remove beforeSubmit.',
        docsUrl: makePaymentDocumentationUrl(attributes),
      });
    }
    if (evidence.state === 'present') {
      return callbackPresent(
        'beforeSubmit',
        evidence.value,
        {
          presentTitle: 'beforeSubmit callback is present.',
          documentationUrl: callbackDocumentationUrl(attributes, 'sessions'),
        },
        context
      );
    }
    return evidence.state === 'unobserved'
      ? callbackAbsenceUnverified('beforeSubmit', context)
      : info('beforeSubmit callback is not set.');
  },
});
