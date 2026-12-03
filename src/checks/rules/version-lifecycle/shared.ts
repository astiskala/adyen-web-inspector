/**
The v6 deprecation rules: each lists options Adyen Web v6 removed or renamed, and warns when
observed checkout configuration still sets one.
*/

import type { CheckoutConfig, ScanPayload } from '../../../shared/types.js';
import { CALLBACK_KEYS, STRING_OPTION_KEYS } from '../../../shared/checkout-config-schema.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import type { CheckContext, CheckOutcome } from '../../define-check.js';

const UPGRADE_DOCS_URL =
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

function canVerifyAbsence(payload: ScanPayload, items: readonly DeprecatedItem[]): boolean {
  return (
    items.every(
      (item) => readCheckoutField(payload, item.key, { includeInferred: false }).state === 'absent'
    ) && KNOWN_FIELDS.some((key) => isCaptured(payload, key))
  );
}

interface DeprecationCheck {
  readonly items: readonly DeprecatedItem[];
  readonly skipTitle: string;
  readonly passTitle: string;
  readonly singular: string;
  readonly plural: string;
  readonly remediation: string;
}

/**
Warns for each listed item observed in captured configuration, passes when absence is verified,
and skips otherwise.
*/
export function runDeprecationCheck(
  payload: ScanPayload,
  check: DeprecationCheck,
  { warn, skip, pass }: Pick<CheckContext, 'warn' | 'skip' | 'pass'>
): CheckOutcome {
  const found = check.items.filter((item) => isCaptured(payload, item.key));
  if (found.length === 0) {
    return canVerifyAbsence(payload, check.items)
      ? pass(check.passTitle)
      : skip(check.skipTitle, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
  }

  const names = found.map((item) => item.label).join(', ');
  return warn({
    title: `Deprecated v6 ${found.length === 1 ? check.singular : check.plural} detected: ${names}.`,
    detail: found.map((item) => `${item.label}: ${item.remediation}`).join('\n'),
    remediation: check.remediation,
    docsUrl: UPGRADE_DOCS_URL,
  });
}
