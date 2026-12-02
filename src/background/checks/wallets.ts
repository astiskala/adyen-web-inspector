/**
Wallet browser checks (security): secure context, embedded payment permission,
and the observed Google Pay script load. Only apply to a wallet observed in
the same frame. These checks do not test shopper eligibility or registration.
*/

import type { ScanPayload, WalletFrameEvidence, WalletMethod } from '../../shared/types.js';
import { createRegistry, type CheckContext, type CheckOutcome } from './registry.js';

const CATEGORY = 'security';
const STRINGS = {
  APPLE: {
    name: 'Apple Pay',
    docs: 'https://docs.adyen.com/payment-methods/apple-pay/web-drop-in#apple-pay-with-iframes',
  },
  GOOGLE: {
    name: 'Google Pay',
    docs: 'https://developers.google.com/pay/api/web/guides/tutorial#js-load',
  },
  NOT_OBSERVED: 'The wallet was not observed in the inspected checkout.',
  HTTPS: 'Serve the checkout and every page embedding it over trusted HTTPS.',
  PERMISSION:
    'Delegate payment to the checkout iframe with allow="payment". Check the Permissions-Policy header and every ancestor iframe for restrictions.',
  SAFARI: 'Verify payment permission for the checkout iframe in a supported Safari version.',
  CONTEXT_UNKNOWN:
    'Chrome did not expose the browser context or payment permission for every wallet frame.',
  SCRIPT: 'Google Pay script',
  SCRIPT_BLOCKED: 'The page’s enforced Content Security Policy blocked pay.js.',
  SCRIPT_FAILED: 'Chrome reported an error while loading pay.js.',
  SCRIPT_CSP_FIX:
    'Allow the Google Pay script under your enforced script policy, including any required nonce.',
  SCRIPT_LOAD_FIX:
    'Check the browser Network panel for the request to https://pay.google.com/gp/p/js/pay.js.',
  SCRIPT_NOT_ATTEMPTED: 'No result was observed for the Google Pay script load in a wallet frame.',
} as const;

function walletFrames({ page }: ScanPayload, method: WalletMethod): readonly WalletFrameEvidence[] {
  return (page.walletFrames ?? []).filter(({ methods }) => methods.includes(method));
}

function frameLabel({ hostname, embedded }: WalletFrameEvidence): string {
  const location = embedded ? 'checkout iframe' : 'top-level checkout';
  return hostname === '' ? `The ${location}` : `The ${location} on ${hostname}`;
}

function checkWalletContext(
  payload: ScanPayload,
  { pass, fail, skip, notice }: CheckContext,
  method: WalletMethod
): CheckOutcome {
  const { name, docs } = method === 'applepay' ? STRINGS.APPLE : STRINGS.GOOGLE;
  const frames = walletFrames(payload, method);
  if (frames.length === 0) return skip(`${name} browser context`, STRINGS.NOT_OBSERVED);
  const insecure = frames.find(({ secureContext }) => secureContext === false);
  if (insecure !== undefined) {
    return fail(
      `${name} is not in a secure context`,
      `${frameLabel(insecure)} is not a secure context in Chrome.`,
      STRINGS.HTTPS,
      docs
    );
  }

  const denied = frames.find(
    ({ embedded, paymentAllowed }) =>
      paymentAllowed === false && (method === 'googlepay' || embedded)
  );
  if (denied !== undefined) {
    const detail = `${frameLabel(denied)} does not have payment permission in Chrome.`;
    return method === 'googlepay'
      ? fail('Google Pay is blocked by payment permission', detail, STRINGS.PERMISSION, docs)
      : notice('Verify payment permission for Apple Pay', detail, STRINGS.SAFARI, docs);
  }
  const isUnknown = frames.some(
    ({ secureContext, paymentAllowed }) =>
      secureContext !== true || (method === 'googlepay' && paymentAllowed !== true)
  );
  return isUnknown
    ? notice(`Verify the ${name} browser context`, STRINGS.CONTEXT_UNKNOWN, undefined, docs)
    : pass(`${name} browser context checked`);
}

export const WALLET_CHECKS = createRegistry(CATEGORY)
  .add('wallet-apple-pay-context', (payload, context) =>
    checkWalletContext(payload, context, 'applepay')
  )
  .add('wallet-google-pay-context', (payload, context) =>
    checkWalletContext(payload, context, 'googlepay')
  )
  .add('wallet-google-pay-script', (payload, { pass, fail, skip, notice }) => {
    const frames = walletFrames(payload, 'googlepay');
    if (frames.length === 0) return skip(STRINGS.SCRIPT, STRINGS.NOT_OBSERVED);
    if (frames.some(({ googlePayScript }) => googlePayScript === 'blocked')) {
      return fail(
        'Google Pay script is blocked by CSP',
        STRINGS.SCRIPT_BLOCKED,
        STRINGS.SCRIPT_CSP_FIX,
        STRINGS.GOOGLE.docs
      );
    }
    if (frames.some(({ googlePayScript }) => googlePayScript === 'failed')) {
      return notice(
        'Google Pay script did not load in Chrome',
        STRINGS.SCRIPT_FAILED,
        STRINGS.SCRIPT_LOAD_FIX,
        STRINGS.GOOGLE.docs
      );
    }
    return frames.every(({ googlePayScript }) => googlePayScript === 'loaded')
      ? pass('Google Pay script loaded')
      : skip(STRINGS.SCRIPT, STRINGS.SCRIPT_NOT_ATTEMPTED);
  })
  .getChecks();
