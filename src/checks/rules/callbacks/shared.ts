/**
What the callback rules share: where Adyen documents each callback, how a callback's registration
is read, and the two registration rules that several callbacks follow.
*/

import type {
  CallbackSource,
  CheckoutConfig,
  ImplementationAttributes,
  ScanPayload,
} from '../../../shared/types.js';
import type { CALLBACK_KEYS } from '../../../shared/checkout-config-schema.js';
import { readCheckoutField, type CheckoutFieldEvidence } from '../../../shared/scan-evidence.js';
import type { OnSubmitSource } from '../../callback-source.js';
import { documentationIntegration, SKIP_REASONS } from '../../constants.js';
import type { CheckContext, CheckOutcome } from '../../define-check.js';

type CallbackKey = (typeof CALLBACK_KEYS)[number];

const SESSIONS_FLOW_SKIP_REASON = 'Sessions flow detected.';
const CALLBACK_ABSENCE_UNVERIFIED_REASON =
  'Callback absence could not be verified in partial config.';

const FLOW_DOCS = {
  advanced: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#add',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Components#add',
  },
  sessions: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#configure',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Components#configure',
  },
} as const;

export const SIGNAL_LIST = new Intl.ListFormat('en', { type: 'conjunction' });

/**
Where Adyen documents the callbacks of the given flow, for the scan's integration.
*/
export function callbackDocumentationUrl(
  attributes: ImplementationAttributes,
  flow: 'sessions' | 'advanced'
): string {
  return FLOW_DOCS[flow][documentationIntegration(attributes)];
}

/**
Where Adyen documents making a payment from onSubmit, for the scan's integration.
*/
export function makePaymentDocumentationUrl(attributes: ImplementationAttributes): string {
  return `https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=${documentationIntegration(attributes)}#make-a-payment`;
}

/**
A known flow always has at least one signal: Advanced flow requires checkout configuration.
*/
export function sessionSignals(signals: ImplementationAttributes['flow']['signals']): string[] {
  const sources: string[] = [];
  if (signals.hasSessionsRequest) sources.push('a Sessions API request');
  if (signals.hasSessionConfig) sources.push('a session object in checkout configuration');
  if (signals.hasAnalyticsSessionId) sources.push('an analytics sessionId');
  return sources;
}

/**
Where a callback is registered, from captured configuration only.
*/
export function readCallback(
  payload: ScanPayload,
  key: CallbackKey
): CheckoutFieldEvidence<CallbackKey> {
  return readCheckoutField(payload, key, { includeInferred: false });
}

/**
Whether the scan captured no checkout configuration at all.
*/
export function isConfigMissing<K extends keyof CheckoutConfig>(
  evidence: CheckoutFieldEvidence<K>
): boolean {
  return evidence.state === 'unobserved' && evidence.reason === 'no-config';
}

/**
Skip reason for onSubmit source that could not be read.
*/
export function unavailableSourceReason(
  source: Extract<OnSubmitSource, { status: 'unavailable' }>
): string {
  if (source.reason === 'no-config') return SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED;
  return source.reason === 'sessions-flow'
    ? SESSIONS_FLOW_SKIP_REASON
    : 'onSubmit source not available.';
}

/**
A present callback: a pass when registered on AdyenCheckout, a warning when only on a component.
*/
export function callbackPresent(
  label: CallbackKey,
  registration: CallbackSource,
  { presentTitle, documentationUrl }: { presentTitle: string; documentationUrl: string },
  { pass, warn }: Pick<CheckContext, 'pass' | 'warn'>
): CheckOutcome {
  return registration === 'component'
    ? warn({
        title: `${label} is handled at the component level.`,
        detail: `${label} was detected on a component rather than AdyenCheckout. Registering callbacks at the AdyenCheckout level ensures they apply to all payment methods.`,
        remediation: `Move ${label} from your component configuration to the AdyenCheckout initialisation.`,
        docsUrl: documentationUrl,
      })
    : pass(presentTitle);
}

/**
A callback that can only be verified missing in complete configuration.
*/
export function callbackAbsenceUnverified(
  label: CallbackKey,
  { skip }: Pick<CheckContext, 'skip'>
): CheckOutcome {
  return skip(`${label} check skipped.`, CALLBACK_ABSENCE_UNVERIFIED_REASON);
}

interface AdvancedRequiredCallback {
  readonly key: CallbackKey;
  readonly presentTitle: string;
  readonly missingTitle: string;
  readonly missingDetail?: string;
  readonly remediation: string;
}

/**
A callback the Advanced flow requires: skipped for Sessions, failed when verifiably missing.
*/
export function runAdvancedRequiredCallback(
  payload: ScanPayload,
  callback: AdvancedRequiredCallback,
  context: Pick<CheckContext, 'attributes' | 'pass' | 'warn' | 'fail' | 'skip'>
): CheckOutcome {
  const { attributes, fail, skip } = context;
  const label = callback.key;
  const evidence = readCallback(payload, label);

  if (isConfigMissing(evidence)) {
    return skip(`${label} check skipped.`, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
  }
  if (attributes.flow.value === 'sessions') {
    return skip(`${label} check skipped.`, SESSIONS_FLOW_SKIP_REASON);
  }

  const documentationUrl = callbackDocumentationUrl(attributes, 'advanced');
  if (evidence.state === 'present') {
    return callbackPresent(
      label,
      evidence.value,
      { presentTitle: callback.presentTitle, documentationUrl },
      context
    );
  }
  return evidence.state === 'unobserved'
    ? callbackAbsenceUnverified(label, context)
    : fail({
        title: callback.missingTitle,
        detail: callback.missingDetail,
        remediation: callback.remediation,
        docsUrl: documentationUrl,
      });
}

interface OutcomeCallback {
  readonly key: CallbackKey;
  readonly presentTitle: string;
  readonly missingTitle: string;
  readonly sessions: { readonly detail: string; readonly remediation: string };
  readonly advanced: { readonly detail: string; readonly remediation: string };
}

/**
A payment-outcome callback: failed when verifiably missing in Sessions, where Adyen Web reports
the outcome only through it, and warned otherwise.
*/
export function runOutcomeCallback(
  payload: ScanPayload,
  callback: OutcomeCallback,
  context: Pick<CheckContext, 'attributes' | 'pass' | 'warn' | 'fail' | 'skip'>
): CheckOutcome {
  const { attributes, fail, skip, warn } = context;
  const label = callback.key;
  const evidence = readCallback(payload, label);

  if (isConfigMissing(evidence)) {
    return skip(`${label} check skipped.`, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
  }

  const flow = attributes.flow.value === 'sessions' ? 'sessions' : 'advanced';
  const documentationUrl = callbackDocumentationUrl(attributes, flow);
  if (evidence.state === 'present') {
    return callbackPresent(
      label,
      evidence.value,
      { presentTitle: callback.presentTitle, documentationUrl },
      context
    );
  }
  if (evidence.state === 'unobserved') {
    return callbackAbsenceUnverified(label, context);
  }
  const report = flow === 'sessions' ? fail : warn;
  return report({ title: callback.missingTitle, ...callback[flow], docsUrl: documentationUrl });
}
