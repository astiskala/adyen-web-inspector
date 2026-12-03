import { defineCheck } from '../../define-check.js';
import {
  GOOGLE_PAY_DOCS_URL,
  WALLET_CONTEXT_UNKNOWN_REMEDIATION,
  WALLET_NOT_OBSERVED,
  walletFrameLabel,
  walletFrames,
} from './shared.js';

export const walletGooglePayContext = defineCheck({
  id: 'wallet-google-pay-context',
  category: 'security',
  description: [
    'Fails if any observed Google Pay frame is insecure or the browser reports that payment permission is denied. Unknown context or permission needs manual verification. Check the checkout document and its embedding permissions, not just the top-level URL.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, { pass, fail, skip, notice }) => {
    const frames = walletFrames(payload, 'googlepay');
    if (frames.length === 0) {
      return skip('Google Pay browser context check skipped.', WALLET_NOT_OBSERVED);
    }

    const insecure = frames.find(({ secureContext }) => secureContext === false);
    if (insecure !== undefined) {
      return fail({
        title: 'Google Pay is not in a secure context.',
        detail: `${walletFrameLabel(insecure)} is not a secure context in Chrome.`,
        remediation: 'Serve the checkout and every page embedding it over trusted HTTPS.',
        docsUrl: GOOGLE_PAY_DOCS_URL,
      });
    }

    const denied = frames.find(({ paymentAllowed }) => paymentAllowed === false);
    if (denied !== undefined) {
      return fail({
        title: 'Google Pay is blocked by payment permission.',
        detail: `${walletFrameLabel(denied)} does not have payment permission in Chrome.`,
        remediation:
          'Delegate payment to the checkout iframe with allow="payment". Check the Permissions-Policy header and every ancestor iframe for restrictions.',
        docsUrl: GOOGLE_PAY_DOCS_URL,
      });
    }
    return frames.some(
      ({ secureContext, paymentAllowed }) => secureContext !== true || paymentAllowed !== true
    )
      ? notice({
          title: 'Verify the Google Pay browser context.',
          detail:
            'Chrome did not expose the browser context or payment permission for every wallet frame.',
          remediation: WALLET_CONTEXT_UNKNOWN_REMEDIATION,
          docsUrl: GOOGLE_PAY_DOCS_URL,
        })
      : pass('Google Pay runs in a secure context with payment permission.');
  },
});
