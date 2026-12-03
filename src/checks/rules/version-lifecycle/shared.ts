/**
What the v6 deprecation rules share: each lists options Adyen Web v6 removed or renamed, and
these read which of them captured checkout configuration still sets.
*/

import type { CheckoutConfig, ScanPayload } from '../../../shared/types.js';
import { CALLBACK_KEYS, STRING_OPTION_KEYS } from '../../../shared/checkout-config-schema.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';

export const UPGRADE_DOCS_URL =
  'https://docs.adyen.com/online-payments/upgrade-your-integration/upgrade-to-web-v6';

type ConfigKey = keyof CheckoutConfig;

export interface DeprecatedItem {
  readonly key: ConfigKey;
  readonly label: string;
  readonly remediation: string;
}

/**
Non-deprecated fields used as evidence that checkout config was captured.
*/
const KNOWN_FIELDS: readonly ConfigKey[] = [
  ...STRING_OPTION_KEYS,
  'riskEnabled',
  'analyticsEnabled',
  'hasSession',
  ...CALLBACK_KEYS,
];

function isCaptured(payload: ScanPayload, key: ConfigKey): boolean {
  return readCheckoutField(payload, key, { includeInferred: false }).state === 'present';
}

/**
The listed items that captured configuration sets.
*/
export function findDeprecated(
  payload: ScanPayload,
  items: readonly DeprecatedItem[]
): readonly DeprecatedItem[] {
  return items.filter((item) => isCaptured(payload, item.key));
}

/**
Whether captured configuration shows that none of the listed items is set.
*/
export function canVerifyAbsence(payload: ScanPayload, items: readonly DeprecatedItem[]): boolean {
  return (
    items.every(
      (item) => readCheckoutField(payload, item.key, { includeInferred: false }).state === 'absent'
    ) && KNOWN_FIELDS.some((key) => isCaptured(payload, key))
  );
}

/**
The names of the items found, and what to do about each, one per line.
*/
export function describeDeprecated(found: readonly DeprecatedItem[]): {
  names: string;
  detail: string;
} {
  return {
    names: found.map((item) => item.label).join(', '),
    detail: found.map((item) => `${item.label}: ${item.remediation}`).join('\n'),
  };
}
