import { readOnSubmitSource } from '../../callback-source.js';
import { defineCheck } from '../../define-check.js';
import { callbackDocumentationUrl, unavailableSourceReason } from './shared.js';

export const callbackActionsPattern = defineCheck({
  id: 'callback-actions-pattern',
  category: 'callbacks',
  description: [
    'For captured `onSubmit` source, passes when it recognizes the v6 `actions.resolve()` or `actions.reject()` pattern in all observed handlers. Warns if it sees legacy component callbacks instead, and reports `info` if the pattern is unclear. Skips without applicable callback source.',
  ],
  outcomes: { pass: true, info: true, warn: 'medium', skip: true },
  run: (payload, { attributes, skip, pass, warn, info }) => {
    const onSubmit = readOnSubmitSource(payload, attributes.flow.value);
    if (onSubmit.status === 'unavailable') {
      return skip('Actions pattern check skipped.', unavailableSourceReason(onSubmit));
    }
    if (onSubmit.resolvesActions) {
      return pass('onSubmit uses the v6 actions.resolve() / actions.reject() pattern.');
    }
    return onSubmit.usesComponentCallbacks
      ? warn({
          title: 'onSubmit appears to use v5-style component callbacks.',
          detail:
            'In Adyen Web v6, onSubmit reports the /payments result through actions.resolve() or actions.reject(); no such call was found in the captured source.',
          remediation:
            'Migrate your onSubmit handler from the v5-style component callbacks to the v6 actions pattern.',
          docsUrl: callbackDocumentationUrl(attributes, 'advanced'),
        })
      : info('Cannot determine onSubmit callback pattern from static analysis.');
  },
});
