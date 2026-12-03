import { AD_PIXEL_PATTERNS } from '../../../shared/constants.js';
import { defineCheck } from '../../define-check.js';
import { findThirdPartyScripts, PCI_SCRIPT_INTEGRITY_DOCS_URL } from './shared.js';

export const thirdPartyAdPixels = defineCheck({
  id: '3p-ad-pixels',
  category: 'third-party',
  description: [
    'Asks for manual verification when a script URL matches a known advertising or conversion pixel. The scan does not establish what the pixel collected. Review whether the checkout needs it.',
  ],
  outcomes: { pass: true, notice: 'manual' },
  run: (payload, { pass, notice }) => {
    const found = findThirdPartyScripts(payload, AD_PIXEL_PATTERNS);
    return found.length === 0
      ? pass('No known ad pixels detected.')
      : notice({
          title: `Ad pixel detected: ${found.join(', ')}.`,
          detail:
            'Ad pixels add scripts to the payment page. PCI DSS requirement 6.4.3 requires an inventory and authorization of all scripts on the payment page. Ad pixels can also expose payment journey metadata to third-party advertising networks.',
          remediation:
            'Move advertising and conversion tracking pixels to the post-payment order confirmation page. If they must remain on the payment page, ensure each pixel is included in your script inventory with a written justification.',
          docsUrl: PCI_SCRIPT_INTEGRITY_DOCS_URL,
        });
  },
});
