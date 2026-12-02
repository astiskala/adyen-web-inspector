import { MIN_SUPPORTED_VERSION } from './constants.js';
import type { CheckoutPage, SdkSupport, VersionInfo } from './types.js';
import { meetsMinimumVersion } from './version-utilities.js';

/**
Reads SDK support from a trusted version, otherwise the legacy checkout API.
A trusted v6+ version takes precedence over structural legacy signals.
*/
export function readSdkSupport(
  { detected, source }: VersionInfo,
  page: Pick<CheckoutPage, 'legacyCheckoutApi'>
): SdkSupport {
  if (detected !== null && source !== undefined && source !== 'bundle') {
    const requirement = meetsMinimumVersion(detected, MIN_SUPPORTED_VERSION);
    if (requirement === 'met') return { status: 'supported', version: detected };
    if (requirement === 'unmet') return { status: 'unsupported', version: detected };
  }
  return page.legacyCheckoutApi === true
    ? { status: 'unsupported', version: null }
    : { status: 'unknown' };
}
