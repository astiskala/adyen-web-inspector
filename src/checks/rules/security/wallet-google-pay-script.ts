import { defineCheck } from '../../define-check.js';
import { GOOGLE_PAY_DOCS_URL, WALLET_NOT_OBSERVED, walletFrames } from './shared.js';

const SKIPPED = 'Google Pay script check skipped.';

export const walletGooglePayScript = defineCheck({
  id: 'wallet-google-pay-script',
  category: 'security',
  description: [
    'Fails on an observed CSP block of `pay.js` in a Google Pay frame. Other observed load errors need manual review. Passes only if all observed Google Pay frames report it loaded; an unobserved load is not a failure.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, { pass, fail, skip, unverified, notice }) => {
    const frames = walletFrames(payload, 'googlepay');
    if (frames.length === 0) return skip(SKIPPED, WALLET_NOT_OBSERVED);
    if (frames.some(({ googlePayScript }) => googlePayScript === 'blocked')) {
      return fail({
        title: 'Google Pay script is blocked by CSP.',
        detail: 'The page’s enforced Content Security Policy blocked pay.js.',
        remediation:
          'Allow the Google Pay script under your enforced script policy, including any required nonce.',
        docsUrl: GOOGLE_PAY_DOCS_URL,
      });
    }
    if (frames.some(({ googlePayScript }) => googlePayScript === 'failed')) {
      return notice({
        title: 'Google Pay script did not load in Chrome.',
        detail: 'Chrome reported an error while loading pay.js.',
        remediation:
          'Check the browser Network panel for the request to https://pay.google.com/gp/p/js/pay.js.',
        docsUrl: GOOGLE_PAY_DOCS_URL,
      });
    }
    return frames.every(({ googlePayScript }) => googlePayScript === 'loaded')
      ? pass('Google Pay script loaded.')
      : unverified(
          SKIPPED,
          'No result was observed for the Google Pay script load in a wallet frame.'
        );
  },
});
