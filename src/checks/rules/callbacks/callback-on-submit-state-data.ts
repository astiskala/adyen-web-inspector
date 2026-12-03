import { readOnSubmitSource } from '../../callback-source.js';
import { defineCheck } from '../../define-check.js';
import { makePaymentDocumentationUrl, SIGNAL_LIST, sourceUnavailable } from './shared.js';

const REMEDIATION =
  'On your server, copy only expected state.data fields into /payments and check paymentMethod.type against the methods you offer. Take amount, reference, merchantAccount, and returnUrl from your server’s order record. If clientStateDataIndicator reaches Adyen, review the allowlist; removing the flag alone fixes nothing. In test, add a harmless extra field to state.data, make a test payment, and check the Adyen API logs to see if it arrived.';

export const callbackOnSubmitStateData = defineCheck({
  id: 'callback-on-submit-state-data',
  category: 'callbacks',
  description: [
    'Warns when browser code sets server-owned fields, such as `amount`, `merchantAccount`, `reference`, or `returnUrl`, alongside or into `state.data`. A whole-object handoff or truncated source calls for manual review of what the server actually sends to Adyen. Selected forwarding is informational here; a [separate check](#callback-on-submit-state-data-fields) looks for omitted SDK fields.',
    'Send SDK-produced payment data to your server. Construct `/payments` there from allowed fields and trusted order data. The scan cannot see that allowlist or verify what the server forwarded.',
    'The rule also checks `shopperReference`, `shopperInteraction`, `recurringProcessingModel`, `authenticationData`, `splits`, `additionalData`, `metadata`, `lineItems`, and `captureDelayHours`. It does not flag `channel`, `countryCode`, or `store` beside `state.data`, or nested SDK fields such as `bankAccount.countryCode`.',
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
      return sourceUnavailable(onSubmit, 'onSubmit state.data handling check skipped.', context);
    }

    const { kind, serverFields } = onSubmit.stateData;
    const documentationUrl = makePaymentDocumentationUrl(attributes);
    if (serverFields.length > 0) {
      return warn({
        title: 'onSubmit combines state.data with fields that your server must set.',
        detail: `onSubmit sets ${SIGNAL_LIST.format(serverFields)} together with state.data in the browser. A shopper can change anything the browser sends, so these values must come from your server. The Inspector cannot inspect your server.`,
        remediation: REMEDIATION,
        docsUrl: documentationUrl,
      });
    }
    if (kind === 'whole') {
      return notice({
        title: 'Verify that your server builds /payments from selected state.data fields.',
        detail:
          'Forwarding state.data to your server is expected. The risk is copying untrusted browser data directly into /payments instead of building the request from an allowlist on the server. The Inspector cannot inspect your server.',
        remediation: REMEDIATION,
        docsUrl: documentationUrl,
      });
    }
    if (onSubmit.truncated) {
      return notice({
        title: 'Verify how onSubmit forwards state.data and how your server uses it.',
        detail:
          'The captured callback source reached the capture limit and can be incomplete. Regardless of what onSubmit forwards, your server must allowlist fields when it builds /payments. The Inspector cannot inspect your server.',
        remediation: REMEDIATION,
        docsUrl: documentationUrl,
      });
    }
    return kind === 'unknown'
      ? info('Cannot determine how onSubmit passes state.data on.')
      : info(
          'onSubmit appears to send selected state.data fields.',
          'Selecting fields in the browser does not protect /payments. Your server must allowlist fields when it builds the request. The Inspector cannot inspect your server.'
        );
  },
});
