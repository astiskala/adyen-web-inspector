import { defineCheck } from '../../define-check.js';
import { runRequestCheck } from './shared.js';

export const securityCspImgSource = defineCheck({
  id: 'security-csp-img-src',
  category: 'security',
  description: [
    "Warns at low impact if the checkout environment's CDN payment-method logos would be blocked by any enforced `img-src` (or its `default-src` fallback). Skips without an enforced policy or a usable environment.",
  ],
  outcomes: { pass: true, warn: 'low', skip: true },
  run: (payload, context) =>
    runRequestCheck(
      'img-src',
      {
        skipTitle: 'CSP img-src check skipped.',
        passTitle: 'CSP img-src allows Adyen payment method logos.',
        warnTitle: 'CSP img-src may block Adyen payment method logos.',
        warnConsequence:
          'Adyen Web loads payment method and card brand logos from this origin, so blocked images leave empty icons in checkout.',
        warnRemediation:
          'Allow the Adyen CDN origin in img-src (or default-src when img-src is not set). Adyen recommends img-src *.',
      },
      payload,
      context
    ),
});
