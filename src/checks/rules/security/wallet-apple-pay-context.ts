import { defineCheck } from '../../define-check.js';
import { checkWalletContext } from './shared.js';

export const walletApplePayContext = defineCheck({
  id: 'wallet-apple-pay-context',
  category: 'security',
  description: [
    'Fails when any observed Apple Pay frame is not a secure context in Chrome. An embedded frame with denied payment permission is a request to verify in Safari, not an Apple Pay failure verdict. Unknown secure context also needs manual review.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, context) => checkWalletContext(payload, context, 'applepay'),
});
