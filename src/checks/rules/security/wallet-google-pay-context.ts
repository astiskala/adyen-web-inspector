import { defineCheck } from '../../define-check.js';
import { checkWalletContext } from './shared.js';

export const walletGooglePayContext = defineCheck({
  id: 'wallet-google-pay-context',
  category: 'security',
  description: [
    'Fails if any observed Google Pay frame is insecure or the browser reports that payment permission is denied. Unknown context or permission needs manual verification. Check the checkout document and its embedding permissions, not just the top-level URL.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, context) => checkWalletContext(payload, context, 'googlepay'),
});
