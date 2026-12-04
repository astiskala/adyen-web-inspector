import type { ScanPayload, WalletMethod } from '../../../shared/types.js';
import { meetsMinimumVersion } from '../../../shared/version-utilities.js';
import { defineCheck } from '../../define-check.js';
import { WALLET_LABELS, WALLET_NOT_OBSERVED, walletFrames } from './shared.js';

/**
The component types Adyen Web reports each wallet under.
*/
const WALLET_TYPES: Readonly<Record<WalletMethod, readonly string[]>> = {
  applepay: ['applepay'],
  googlepay: ['googlepay', 'paywithgoogle'],
};

/**
A wallet is shown when its button or its Drop-in entry is in a frame that runs it, or Adyen Web
reported rendering it.
*/
function isShown(payload: ScanPayload, method: WalletMethod): boolean {
  return (
    walletFrames(payload, method).some(({ shown = [] }) => shown.includes(method)) ||
    (payload.analytics?.rendered ?? []).some(({ type }) => WALLET_TYPES[method].includes(type))
  );
}

/**
What the scan observed that can keep the wallet from showing.
*/
function describeReasons(payload: ScanPayload, method: WalletMethod): string {
  const types = WALLET_TYPES[method];
  const { unavailable = [], errors = [] } = payload.analytics ?? {};
  const isBeforeApplePayInChrome =
    method === 'applepay' &&
    meetsMinimumVersion(payload.versionInfo.detected, '6.10.0') === 'unmet';
  const reasons = [
    ...(unavailable.some((type) => types.includes(type))
      ? ['Drop-in reported that it did not render it']
      : []),
    ...errors
      .filter(({ component }) => types.includes(component))
      .map(({ type, code = '' }) => `Adyen Web reported ${type} ${code}`.trim()),
    ...(isBeforeApplePayInChrome
      ? ['Adyen Web before 6.10.0 offers Apple Pay in Safari only']
      : []),
  ];
  return `${WALLET_LABELS[method]}: ${reasons.length === 0 ? 'the scan observed no reason' : reasons.join('; ')}.`;
}

export const walletButtonShown = defineCheck({
  id: 'wallet-button-shown',
  category: 'wallets',
  description: [
    'Reports, without grading it, a wallet the page created that is not shown: neither its button nor its entry in Drop-in’s list is in the frame that runs it, and Adyen Web did not report rendering it. It adds what the scan observed that can explain it: Drop-in reporting that it did not render the wallet (Adyen Web 6.42.0 and later), an error Adyen Web reported for the wallet, or Adyen Web before 6.10.0, which offers Apple Pay in Safari only.',
    'Adyen Web shows a wallet only when the wallet says it can pay in this browser, and a standalone component only once the page mounts it, so a wallet that is not shown in Chrome can still show for a shopper in another browser. The scan reads the page as it is when scanned; a wallet inside a shadow root next to other checkout elements can be missed.',
  ],
  outcomes: { pass: true, info: true, skip: true },
  run: (payload, { pass, info, skip }) => {
    const observed = (['applepay', 'googlepay'] as const).filter(
      (method) => walletFrames(payload, method).length > 0
    );
    if (observed.length === 0) return skip('Wallet button check skipped.', WALLET_NOT_OBSERVED);
    const hidden = observed.filter((method) => !isShown(payload, method));
    if (hidden.length === 0) return pass('Every observed wallet is shown in the page.');
    const names = hidden.map((method) => WALLET_LABELS[method]).join(' and ');
    return info(
      `${names} was created but is not shown in the page.`,
      `${hidden.map((method) => describeReasons(payload, method)).join(' ')} Adyen Web shows a wallet only when the wallet says it can pay in this browser, and a standalone component only once the page mounts it.`
    );
  },
});
