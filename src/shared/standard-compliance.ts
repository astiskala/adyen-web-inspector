/**
Standard Drop-in frontend assessment.

This only evaluates the criteria visible to a browser extension. It does
not claim compliance with the complete Standard integration checklist.
*/

import { INTEGRATION_FLOW_LABELS } from './constants.js';
import type { ImplementationAttributes, StandardCompliance } from './types.js';
import { meetsMinimumVersion } from './version-utilities.js';

const MINIMUM_STANDARD_DROPIN_VERSION = '6.30.0';

const LABELS: Readonly<Record<StandardCompliance['status'], string>> = {
  met: 'Standard Drop-in frontend criteria met',
  'not-met': 'Standard Drop-in criteria not met',
  'not-applicable': 'Standard Drop-in assessment: not applicable',
  unknown: 'Standard Drop-in criteria could not be confirmed',
};

/**
Copy shared by every view of the Standard Drop-in assessment.
*/
export const STANDARD_COMPLIANCE_COPY = {
  labels: LABELS,
  caveat:
    'This is not a compliance determination. Server-side API version, webhooks, account setup, security, testing, and go-live requirements require manual review.',
  checklistLabel: 'Standard integration checklist',
  checklistUrl: 'https://docs.adyen.com/standard',
} as const;

/**
Evaluates the browser-visible requirements for Adyen Standard Drop-in: the
SDK version, Sessions flow, and Drop-in. An integration known to use another
flow or flavor is not applicable rather than failing, and a criterion the
scan could not confirm is unknown rather than unmet.
*/
export function computeStandardCompliance(
  sdkVersion: string | null,
  attributes: ImplementationAttributes
): StandardCompliance {
  const flow = attributes.flow.value;
  const flavor = attributes.flavor.value;

  const other: string[] = [];
  if (flow === 'advanced') {
    other.push(`This integration uses ${INTEGRATION_FLOW_LABELS[flow]} flow, not Sessions flow.`);
  }
  if (flavor !== 'Drop-in' && flavor !== 'Unknown') {
    other.push(`This integration uses ${flavor}, not Drop-in.`);
  }
  if (other.length > 0) return { status: 'not-applicable', reasons: other };

  const sdkRequirement = meetsMinimumVersion(sdkVersion, MINIMUM_STANDARD_DROPIN_VERSION);
  const unconfirmed: string[] = [];
  if (sdkRequirement === 'unknown') {
    unconfirmed.push(
      `Web Drop-in ${MINIMUM_STANDARD_DROPIN_VERSION} or later could not be verified.`
    );
  }
  if (flow === 'unknown') unconfirmed.push('Sessions flow could not be confirmed.');
  if (flavor === 'Unknown') unconfirmed.push('Drop-in could not be confirmed.');

  if (sdkRequirement === 'unmet') {
    return {
      status: 'not-met',
      reasons: [
        `Web Drop-in ${MINIMUM_STANDARD_DROPIN_VERSION} or later is required.`,
        ...unconfirmed,
      ],
    };
  }
  return unconfirmed.length === 0
    ? { status: 'met', reasons: [] }
    : { status: 'unknown', reasons: unconfirmed };
}
