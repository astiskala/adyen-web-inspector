import { isAdyenCheckoutResource } from '../../../shared/adyen-endpoint.js';
import { defineCheck } from '../../define-check.js';
import { hasMissingSriAttributes, SRI_DOCS_URL } from './shared.js';

export const securitySriCss = defineCheck({
  id: 'security-sri-css',
  category: 'security',
  description: [
    'Warns when an observed Adyen SDK stylesheet link lacks a nonempty `integrity` or `crossorigin` attribute. Adyen recommends Subresource Integrity; it is not a requirement. Skips without applicable links.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, warn, skip }) => {
    const adyenLinks = payload.page.links.filter((l) => isAdyenCheckoutResource(l.href));
    if (adyenLinks.length === 0) {
      return skip('SRI CSS check skipped.', 'No Adyen CDN stylesheets found.');
    }

    const missing = adyenLinks.filter(hasMissingSriAttributes);
    return missing.length > 0
      ? warn({
          title: `${missing.length} Adyen stylesheet ${missing.length === 1 ? 'link' : 'links'} missing SRI attributes.`,
          detail:
            'Without SRI, checkout stylesheets can be tampered with and alter payment form behavior.',
          remediation:
            'Add integrity and crossorigin="anonymous" attributes to Adyen CDN stylesheet links.',
          docsUrl: SRI_DOCS_URL,
        })
      : pass('Adyen stylesheet links have SRI attributes.');
  },
});
