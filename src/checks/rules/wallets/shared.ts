/**
What the wallet rules share: where a wallet was observed, and the wording every wallet rule
uses for it. Each rule decides its own outcomes in its own file.
*/

import type { ScanPayload, WalletFrameEvidence, WalletMethod } from '../../../shared/types.js';

export const WALLET_LABELS: Readonly<Record<WalletMethod, string>> = {
  applepay: 'Apple Pay',
  googlepay: 'Google Pay',
};
export const GOOGLE_PAY_DOCS_URL =
  'https://developers.google.com/pay/api/web/guides/tutorial#js-load';
export const WALLET_NOT_OBSERVED = 'The wallet was not observed in the inspected checkout.';
export const WALLET_CONTEXT_UNKNOWN_REMEDIATION =
  'Confirm that the checkout and every page embedding it are served over HTTPS, and that an embedding iframe delegates payment with allow="payment".';

/**
The frames where the scan observed the wallet's component or wallet-specific analytics.
*/
export function walletFrames(
  { page }: ScanPayload,
  method: WalletMethod
): readonly WalletFrameEvidence[] {
  return (page.walletFrames ?? []).filter(({ methods }) => methods.includes(method));
}

/**
Names a wallet frame in a finding by where it runs, without echoing its URL.
*/
export function walletFrameLabel({ hostname, embedded }: WalletFrameEvidence): string {
  const location = embedded ? 'checkout iframe' : 'top-level checkout';
  return hostname === '' ? `The ${location}` : `The ${location} on ${hostname}`;
}
