import { requiresApplePayDomainFile } from '../../../shared/apple-pay-domain.js';
import { defineCheck } from '../../define-check.js';
import { WALLET_NOT_OBSERVED, walletFrames } from './shared.js';

const SKIPPED = 'Apple Pay domain association check skipped.';

export const walletApplePayDomain = defineCheck({
  id: 'wallet-apple-pay-domain',
  category: 'wallets',
  description: [
    'Where the scan observes Apple Pay that needs it, it requests the Apple Pay domain association file from the hostname Apple Pay most likely validates with: the Apple Pay `domainName` option, else the hostname of the frame that runs Apple Pay, which Adyen Web sends when it requests the Apple Pay session. The request carries no credentials and follows no redirects ([how the file is read](/src/shared/apple-pay-domain.ts)).',
    "Adyen's Apple Pay certificate needs the file on live only: it must be served as `text/plain` and match Adyen's reference file byte for byte. The merchant's own certificate, which Apple Pay's `onValidateMerchant` shows, needs its `.txt` file in every environment, and the check passes when that file is served and is not an HTML page; on live, the `.txt` file also counts when Adyen's file is not served. Skips otherwise, without a request. Warns when the file is missing, redirected, refused, or altered.",
    'A browser cannot see which hostnames are registered with Apple or Adyen, whether Apple verified the domain, or whether Apple can reach the file, so a warning is suspected and a pass shows only that the file is served. Check another hostname in the Wallets tab of the DevTools panel.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'suspected' }, skip: true },
  run: (payload, { attributes, pass, warn, skip, unverified }) => {
    if (walletFrames(payload, 'applepay').length === 0) return skip(SKIPPED, WALLET_NOT_OBSERVED);
    if (!requiresApplePayDomainFile(payload, attributes.environment.value)) {
      return skip(
        SKIPPED,
        'Adyen’s Apple Pay certificate needs the file on live only, and Apple Pay does not set onValidateMerchant, which the merchant’s own certificate needs.'
      );
    }
    const domain = payload.applePayDomain;
    if (domain === undefined) {
      return unverified(SKIPPED, 'The scan found no public hostname for Apple Pay to check.');
    }

    const { hostname, basis, status, message } = domain;
    const checked = `The scan checked ${hostname}, taken from ${basis}.`;
    if (status === 'inconclusive') return unverified(SKIPPED, `${message} ${checked}`);
    if (status === 'pass') {
      return pass(
        `Apple Pay domain association file is served on ${hostname}.`,
        `${message} ${checked} The scan cannot see whether that hostname is registered.`
      );
    }
    return warn({
      title: `Apple Pay domain association file check failed on ${hostname}.`,
      observed: message,
      detail: `${checked} Apple reads this file to verify a domain, and Apple Pay can stop working on a domain Apple cannot verify.`,
      remediation: `Serve the unmodified association file for your Apple Pay certificate from ${hostname}, without redirects or authentication. If you registered another hostname, check it in the Wallets tab of the DevTools panel.`,
      docsUrl: 'https://docs.adyen.com/payment-methods/apple-pay/apple-pay-certificate',
    });
  },
});
