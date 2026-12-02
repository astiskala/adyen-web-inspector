/**
SDK presence — whether Adyen Web is loaded on the inspected page. Presence
is distinct from checkout activity: a loaded SDK does not mean checkout is
mounted or in use.
*/

import { isAdyenCheckoutResource } from './adyen-endpoint.js';
import type { PageExtractResult, ScanPayload, SdkPresence } from './types.js';

const ADYEN_SCRIPT_HINT_PATTERN = /checkoutshopper-|@adyen|adyen/i;

/**
Detects SDK presence from metadata, an Adyen-hosted SDK script, captured or mounted
configuration, or SDK fields in Adyen checkout analytics. Callers read configuration
evidence through scan-evidence; inferred options and static DOM alone do not prove presence.
*/
export function detectSdkPresence(
  { page, analytics }: Pick<ScanPayload, 'page' | 'analytics'>,
  hasCheckoutConfig: boolean
): SdkPresence {
  if (page.adyenMetadata !== null) return { detected: true, source: 'metadata' };
  if (page.scripts.some((script) => isAdyenCheckoutResource(script.src))) {
    return { detected: true, source: 'adyen-script' };
  }
  if (hasCheckoutConfig) return { detected: true, source: 'checkout-config' };
  return analytics !== null && Object.keys(analytics.sdk).length > 0
    ? { detected: true, source: 'analytics' }
    : { detected: false, source: 'none' };
}

/**
Returns true when any script URL mentions Adyen, including bundles hosted
elsewhere. This is a hint that the SDK may still be loading, not presence.
*/
export function hasAdyenScriptHint(page: Pick<PageExtractResult, 'scripts'>): boolean {
  return page.scripts.some((script) => ADYEN_SCRIPT_HINT_PATTERN.test(script.src));
}
