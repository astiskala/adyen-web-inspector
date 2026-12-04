import { defineCheck } from '../../define-check.js';
import { readDocumentHeader } from '../../page-policy.js';
import { WALLET_NOT_OBSERVED, walletFrames } from './shared.js';

const SKIPPED = 'Google Pay opener policy check skipped.';

export const walletGooglePayOpenerPolicy = defineCheck({
  id: 'wallet-google-pay-opener-policy',
  category: 'wallets',
  description: [
    'Warns when a page that runs Google Pay is served with `Cross-Origin-Opener-Policy: same-origin`. A browser that shows the Google Pay payment sheet in a pop-up then cuts the pop-up off from the page, which Google reports as `OR_BIBED_15`. Google sees this mostly outside Chromium browsers, so a test in Chrome may not show it. Passes for any other policy, or none.',
    'The policy of the top-level page applies. When checkout runs in an iframe, the scan has the headers of the iframe’s document only, so the check is not verified.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, warn, skip, unverified }) => {
    if (walletFrames(payload, 'googlepay').length === 0) return skip(SKIPPED, WALLET_NOT_OBSERVED);
    if (payload.page.checkoutInIframe) {
      return unverified(
        SKIPPED,
        'Checkout runs in an iframe, and the scan did not read the headers of the page that embeds it.'
      );
    }
    const policy = readDocumentHeader(payload, 'cross-origin-opener-policy');
    if (policy.state === 'unavailable') {
      return unverified(SKIPPED, 'The response headers of the checkout page were not available.');
    }
    return policy.state === 'present' && /^\s*same-origin\s*(?:;|$)/i.test(policy.value)
      ? warn({
          title: 'Cross-Origin-Opener-Policy can block the Google Pay payment sheet.',
          observed: `Cross-Origin-Opener-Policy: ${policy.value}`,
          detail:
            'With same-origin, a browser that shows the Google Pay payment sheet in a pop-up cuts the pop-up off from the checkout page, and the payment fails with OR_BIBED_15. Google reports this mostly outside Chromium browsers, so a test in Chrome may not show it.',
          remediation:
            'Serve the checkout page with Cross-Origin-Opener-Policy: same-origin-allow-popups.',
          docsUrl: 'https://developers.google.com/pay/api/web/support/troubleshooting',
        })
      : pass('Cross-Origin-Opener-Policy does not block the Google Pay payment sheet.');
  },
});
