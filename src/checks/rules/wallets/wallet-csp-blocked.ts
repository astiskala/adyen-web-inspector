import { defineCheck } from '../../define-check.js';
import { PCI_SCRIPT_SECURITY_DOCS_URL } from '../security/shared.js';
import { WALLET_LABELS, WALLET_NOT_OBSERVED } from './shared.js';

export const walletCspBlocked = defineCheck({
  id: 'wallet-csp-blocked',
  category: 'wallets',
  description: [
    "Fails when an enforced Content Security Policy blocked a request to a wallet's own host (`pay.google.com` or `applepay.cdn-apple.com`) in a frame where the scan observed that wallet, under any directive: a frame, a connection, an image. It names each directive. A blocked wallet script is left to [wallet-google-pay-script](#wallet-google-pay-script) and [wallet-apple-pay-script](#wallet-apple-pay-script).",
    'The scan records a block when the browser reports it, from the moment the page loads, so it sees only the requests the wallet has made so far; the payment sheet makes more once the shopper opens it. A pass means only that no block was observed.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (payload, { pass, fail, skip }) => {
    const frames = payload.page.walletFrames ?? [];
    if (frames.length === 0) {
      return skip('Wallet CSP check skipped.', WALLET_NOT_OBSERVED);
    }
    const blocks = frames.flatMap(({ methods, cspBlocks = [] }) =>
      cspBlocks.filter(
        ({ method, directive }) => methods.includes(method) && directive !== 'script-src-elem'
      )
    );
    if (blocks.length === 0) {
      return pass('No Content Security Policy block of a wallet request was observed.');
    }
    const blocked = [
      ...new Set(blocks.map(({ method, directive }) => `${WALLET_LABELS[method]}: ${directive}`)),
    ];
    return fail({
      title: 'CSP blocks requests that a wallet makes.',
      observed: blocked.join('; '),
      detail:
        'The page’s enforced Content Security Policy blocked these requests to the wallet’s own host, so the wallet cannot show its button or its payment sheet.',
      remediation:
        'Allow https://pay.google.com for Google Pay and https://applepay.cdn-apple.com for Apple Pay under each directive listed.',
      docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
    });
  },
});
