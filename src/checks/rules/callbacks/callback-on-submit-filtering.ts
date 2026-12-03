import { readOnSubmitSource } from '../../callback-source.js';
import { defineCheck } from '../../define-check.js';
import { callbackDocumentationUrl, SIGNAL_LIST, unavailableSourceReason } from './shared.js';

const NOTICE_TITLE = 'Verify that onSubmit handles every payment method and action code.';
const REMEDIATION =
  'Refactor onSubmit so all submissions follow a generic fallback path. Method-specific or action-specific logic can be added as an exception, but all other cases should still call actions.resolve(...) or actions.reject(...).';

export const callbackOnSubmitFiltering = defineCheck({
  id: 'callback-on-submit-filtering',
  category: 'callbacks',
  description: [
    'Warns when captured source appears to branch by payment method or action code before submission without a clear catch-all. Truncated source or a visible v6 actions pattern without obvious filtering can still require manual verification. Skips when it has no applicable source.',
  ],
  outcomes: { info: true, notice: 'manual', warn: 'medium', skip: true },
  run: (payload, { attributes, skip, warn, notice, info }) => {
    const onSubmit = readOnSubmitSource(payload, attributes.flow.value);
    if (onSubmit.status === 'unavailable') {
      return skip('onSubmit filtering check skipped.', unavailableSourceReason(onSubmit));
    }
    if (onSubmit.truncated) {
      return notice({
        title: NOTICE_TITLE,
        detail:
          'Captured callback source may be truncated, so complete handling cannot be verified.',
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
      : info('Could not determine onSubmit fallback coverage from callback source.');
  },
});
