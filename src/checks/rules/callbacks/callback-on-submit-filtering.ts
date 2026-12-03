import { readOnSubmitSource } from '../../callback-source.js';
import { defineCheck } from '../../define-check.js';
import { callbackDocumentationUrl, SIGNAL_LIST, sourceUnavailable } from './shared.js';

const NOTICE_TITLE = 'Verify that onSubmit handles every payment method and action code.';
const REMEDIATION =
  'Refactor onSubmit so all submissions follow a generic fallback path. You can add method-specific or action-specific logic as an exception, but all other cases must still call actions.resolve(...) or actions.reject(...).';

export const callbackOnSubmitFiltering = defineCheck({
  id: 'callback-on-submit-filtering',
  category: 'callbacks',
  description: [
    'Warns when captured source appears to branch by payment method or action code before submission without a clear catch-all. Truncated source or a visible v6 actions pattern without obvious filtering can still require manual verification. Skips when it has no applicable source.',
  ],
  outcomes: {
    info: true,
    notice: 'manual',
    warn: { impact: 'medium', certainty: 'suspected' },
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, warn, notice, info } = context;
    const onSubmit = readOnSubmitSource(payload, attributes.flow.value);
    if (onSubmit.status === 'unavailable') {
      return sourceUnavailable(onSubmit, 'onSubmit filtering check skipped.', context);
    }
    if (onSubmit.truncated) {
      return notice({
        title: NOTICE_TITLE,
        detail:
          'The captured callback source reached the capture limit and can be incomplete, so complete handling cannot be verified.',
        remediation:
          'Review the full onSubmit handler and confirm that every payment method and action code reaches actions.resolve(...) or actions.reject(...).',
        docsUrl: callbackDocumentationUrl(attributes, 'advanced'),
      });
    }

    const filters = onSubmit.unhandledFilters;
    if (filters.paymentMethod || filters.actionCode) {
      const filteredTargets: string[] = [];
      if (filters.paymentMethod) filteredTargets.push('payment methods');
      if (filters.actionCode) filteredTargets.push('action codes');
      return warn({
        title: 'onSubmit appears to leave some payment methods or action codes unhandled.',
        detail: `Static analysis detected selective filtering on ${SIGNAL_LIST.format(filteredTargets)} without a clear catch-all branch (else/default).`,
        remediation: REMEDIATION,
        docsUrl: callbackDocumentationUrl(attributes, 'advanced'),
      });
    }

    return onSubmit.resolvesActions
      ? notice({
          title: NOTICE_TITLE,
          detail:
            'A resolution call was found, but static source inspection cannot verify every payment method and action code reaches it.',
          remediation: REMEDIATION,
          docsUrl: callbackDocumentationUrl(attributes, 'advanced'),
        })
      : info('Cannot determine onSubmit fallback coverage from callback source.');
  },
});
