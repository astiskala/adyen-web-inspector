import { meetsMinimumVersion } from '../../../shared/version-utilities.js';
import { defineCheck } from '../../define-check.js';
import { WALLET_NOT_OBSERVED, walletFrames } from './shared.js';

const SKIPPED = 'Apple Pay script check skipped.';
const DOCS_URL = 'https://docs.adyen.com/payment-methods/apple-pay/web-drop-in';
/**
Adyen Web loads Apple's script, which adds Apple Pay to browsers other than Safari, since this version.
*/
const LOADS_APPLE_SCRIPT_SINCE = '6.10.0';

export const walletApplePayScript = defineCheck({
  id: 'wallet-apple-pay-script',
  category: 'wallets',
  description: [
    "Fails on an observed CSP block of Apple's `apple-pay-sdk.js` in an Apple Pay frame: Adyen Web loads the script before it offers Apple Pay, and removes its script element after three failed attempts, so [security-csp-script-src](#security-csp-script-src) can miss the block. Other observed load errors need manual review. Passes only if all observed Apple Pay frames report it loaded.",
    'An unobserved load is not a failure: Adyen Web before 6.10.0 does not load the script, and the check does not apply there.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, { pass, fail, skip, unverified, notice }) => {
    const frames = walletFrames(payload, 'applepay');
    if (frames.length === 0) return skip(SKIPPED, WALLET_NOT_OBSERVED);
    if (frames.some(({ applePayScript }) => applePayScript === 'blocked')) {
      return fail({
        title: 'Apple Pay script is blocked by CSP.',
        detail:
          'The page’s enforced Content Security Policy blocked apple-pay-sdk.js, which Adyen Web loads before it offers Apple Pay.',
        remediation:
          'Allow https://applepay.cdn-apple.com under your enforced script policy, including any required nonce.',
        docsUrl: DOCS_URL,
      });
    }
    if (frames.some(({ applePayScript }) => applePayScript === 'failed')) {
      return notice({
        title: 'Apple Pay script did not load in Chrome.',
        detail: 'Chrome reported an error while loading apple-pay-sdk.js.',
        remediation:
          'Check the browser Network panel for the request to https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js.',
        docsUrl: DOCS_URL,
      });
    }
    if (frames.every(({ applePayScript }) => applePayScript === 'loaded')) {
      return pass('Apple Pay script loaded.');
    }
    return meetsMinimumVersion(payload.versionInfo.detected, LOADS_APPLE_SCRIPT_SINCE) === 'unmet'
      ? skip(SKIPPED, `Adyen Web loads the Apple Pay script from ${LOADS_APPLE_SCRIPT_SINCE}.`)
      : unverified(
          SKIPPED,
          'No result was observed for the Apple Pay script load in a wallet frame.'
        );
  },
});
