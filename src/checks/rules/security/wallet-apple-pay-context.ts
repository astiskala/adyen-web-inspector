import { defineCheck } from '../../define-check.js';
import {
  WALLET_CONTEXT_UNKNOWN_REMEDIATION,
  WALLET_NOT_OBSERVED,
  walletFrameLabel,
  walletFrames,
} from './shared.js';

const DOCS_URL =
  'https://docs.adyen.com/payment-methods/apple-pay/web-drop-in#apple-pay-with-iframes';

export const walletApplePayContext = defineCheck({
  id: 'wallet-apple-pay-context',
  category: 'security',
  description: [
    'Fails when any observed Apple Pay frame is not a secure context in Chrome. An embedded frame with denied payment permission is a request to verify in Safari, not an Apple Pay failure verdict. Unknown secure context also needs manual review.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, { pass, fail, skip, notice }) => {
    const frames = walletFrames(payload, 'applepay');
    if (frames.length === 0) {
      return skip('Apple Pay browser context check skipped.', WALLET_NOT_OBSERVED);
    }

    const insecure = frames.find(({ secureContext }) => secureContext === false);
    if (insecure !== undefined) {
      return fail({
        title: 'Apple Pay is not in a secure context.',
        detail: `${walletFrameLabel(insecure)} is not a secure context in Chrome.`,
        remediation: 'Serve the checkout and every page embedding it over trusted HTTPS.',
        docsUrl: DOCS_URL,
      });
    }

    // Chrome cannot grade Apple Pay's permission, so a denial in an iframe asks for review.
    const denied = frames.find(
      ({ embedded, paymentAllowed }) => embedded && paymentAllowed === false
    );
    if (denied !== undefined) {
      return notice({
        title: 'Verify payment permission for Apple Pay.',
        detail: `${walletFrameLabel(denied)} does not have payment permission in Chrome.`,
        remediation:
          'Verify payment permission for the checkout iframe in a supported Safari version.',
        docsUrl: DOCS_URL,
      });
    }
    return frames.some(({ secureContext }) => secureContext !== true)
      ? notice({
          title: 'Verify the Apple Pay browser context.',
          detail:
            'Chrome did not expose the browser context or payment permission for every wallet frame.',
          remediation: WALLET_CONTEXT_UNKNOWN_REMEDIATION,
          docsUrl: DOCS_URL,
        })
      : pass('Apple Pay runs in a secure context.');
  },
});
