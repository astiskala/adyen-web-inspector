import { readOnSubmitSource } from '../../callback-source.js';
import { defineCheck } from '../../define-check.js';
import { expectedStateDataFields } from '../../state-data-fields.js';
import { makePaymentDocumentationUrl, SIGNAL_LIST, sourceUnavailable } from './shared.js';

const SKIPPED = 'onSubmit state.data fields check skipped.';
const REMEDIATION =
  'Forward the full state.data to your server. Keep paymentMethod complete, including checkoutAttemptId and sdkData when present. Apply the field allowlist when your server builds /payments, not in the browser.';

export const callbackOnSubmitStateDataFields = defineCheck({
  id: 'callback-on-submit-state-data-fields',
  category: 'callbacks',
  description: [
    'Warns when selective field reads appear to omit SDK fields needed for the observed methods or options. The finding names the reads and the missing fields. Skips whole-object forwarding or unavailable source; truncated source needs manual review and unclear forwarding is informational. See [expected fields](/src/checks/state-data-fields.ts).',
  ],
  outcomes: {
    pass: true,
    info: true,
    notice: 'manual',
    warn: { impact: 'medium', certainty: 'suspected' },
    skip: true,
  },
  run: (payload, context) => {
    const { attributes, skip, pass, warn, notice, info } = context;
    const onSubmit = readOnSubmitSource(payload, attributes.flow.value);
    if (onSubmit.status === 'unavailable') {
      return sourceUnavailable(onSubmit, SKIPPED, context);
    }

    const { kind, fields } = onSubmit.stateData;
    if (kind === 'whole') {
      return skip(SKIPPED, 'onSubmit appears to forward state.data as a whole object.');
    }
    if (onSubmit.truncated) {
      return notice({
        title: 'Verify that onSubmit forwards every state.data field needed for payment.',
        detail:
          'The captured callback source reached the capture limit and can be incomplete, so the Inspector cannot check the full handler.',
        remediation: REMEDIATION,
        docsUrl: makePaymentDocumentationUrl(attributes),
      });
    }
    if (kind === 'unknown') {
      return info('Cannot determine which state.data fields onSubmit sends.');
    }

    const missing = expectedStateDataFields(payload).filter((field) => !fields.includes(field));
    if (missing.length === 0) return pass('onSubmit reads the expected state.data fields.');

    const read = fields.map((field) => `state.data.${field}`).join(', ');
    const dropped = SIGNAL_LIST.format(missing.map((field) => `state.data.${field}`));
    return warn({
      title: 'onSubmit appears to drop state.data fields that payments can need.',
      detail: `onSubmit reads ${read} but not ${dropped}. Adyen Web can provide these fields for the applicable payment methods or checkout settings.`,
      remediation: REMEDIATION,
      docsUrl: makePaymentDocumentationUrl(attributes),
    });
  },
});
