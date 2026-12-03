/**
What the callback rules share: where Adyen documents each callback, how a callback's registration
is read, and the two outcomes every registration rule reports the same way (registered only on a
component, and absence that cannot be verified). Each rule decides its outcomes in its own file.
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

export const SESSIONS_FLOW_SKIP_REASON = 'Sessions flow detected.';
const CALLBACK_ABSENCE_UNVERIFIED_REASON =
  'Callback absence cannot be verified in partial checkout configuration.';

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
An onSubmit source that could not be read: not verified when no configuration was captured, and
not applicable in Sessions flow or without an onSubmit to read.
*/
export function sourceUnavailable(
  source: Extract<OnSubmitSource, { status: 'unavailable' }>,
  title: string,
  { skip, unverified }: Pick<CheckContext, 'skip' | 'unverified'>
): CheckOutcome {
  if (source.reason === 'no-config') {
    return unverified(title, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
  }
  return skip(
    title,
    source.reason === 'sessions-flow' ? SESSIONS_FLOW_SKIP_REASON : 'onSubmit source not available.'
  );
}

/**
A present callback: a pass when registered on AdyenCheckout, a low-impact notice when only on a
component, which Adyen Web supports but which leaves other payment methods without the callback.
*/
export function callbackPresent(
  label: CallbackKey,
  registration: CallbackSource,
  { presentTitle, documentationUrl }: { presentTitle: string; documentationUrl: string },
  { pass, notice }: Pick<CheckContext, 'pass' | 'notice'>
): CheckOutcome {
  return registration === 'component'
    ? notice({
        title: `${label} is handled at the component level.`,
        detail: `${label} was detected on a component, not on AdyenCheckout. Adyen Web supports this, but only a callback on AdyenCheckout applies to all payment methods.`,
        remediation: `If other payment methods need ${label}, move it from your component configuration to your AdyenCheckout configuration.`,
        docsUrl: documentationUrl,
      })
    : pass(presentTitle);
}

/**
A callback that can only be verified missing in complete configuration.
*/
export function callbackAbsenceUnverified(
  label: CallbackKey,
  { unverified }: Pick<CheckContext, 'unverified'>
): CheckOutcome {
  return unverified(`${label} check skipped.`, CALLBACK_ABSENCE_UNVERIFIED_REASON);
}
