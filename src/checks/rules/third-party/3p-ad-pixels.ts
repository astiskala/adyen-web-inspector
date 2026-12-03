import { AD_PIXEL_PATTERNS } from '../../../shared/constants.js';
import { defineCheck } from '../../define-check.js';
import { findThirdPartyScripts, PCI_SCRIPT_INTEGRITY_DOCS_URL } from './shared.js';

export const thirdPartyAdPixels = defineCheck({
  id: '3p-ad-pixels',
  category: 'third-party',
  description: [
    'Warns when a script URL matches a known advertising or conversion pixel. The scan does not establish what the pixel collected. Review whether the checkout needs it.',
  ],
  outcomes: { pass: true, warn: 'medium' },
  run: (payload, { pass, warn }) => {
    const found = findThirdPartyScripts(payload, AD_PIXEL_PATTERNS);
    return found.length === 0
      ? pass('No known ad pixels detected.')
      : warn({
          title: `Ad pixel(s) detected: ${found.join(', ')}.`,
          detail:
            'Ad pixels on payment pages add scripts that must be inventoried and authorized per PCI DSS requirement 6.4.3. They can expose payment journey metadata to third-party advertising networks.',
          remediation:
            'Move advertising and conversion tracking pixels to the post-payment order confirmation page. If they must remain on the payment page, ensure each pixel is included in your script inventory with a written justification.',
          docsUrl: PCI_SCRIPT_INTEGRITY_DOCS_URL,
        });
  },
});
