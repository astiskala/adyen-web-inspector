import { isAdyenCheckoutResource } from '../../../shared/adyen-endpoint.js';
import { defineCheck } from '../../define-check.js';
import { hasMissingSriAttributes, SRI_DOCS_URL } from './shared.js';

export const securitySriScript = defineCheck({
  id: 'security-sri-script',
  category: 'security',
  description: [
    'Warns when an observed Adyen-hosted SDK script tag has an absent or empty `integrity` or `crossorigin` attribute. Adyen recommends Subresource Integrity; it is not a requirement. Skips without applicable script tags. It checks attribute presence, not whether the digest matches the bytes.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, warn, skip }) => {
    const adyenScripts = payload.page.scripts.filter((s) => isAdyenCheckoutResource(s.src));
    if (adyenScripts.length === 0) {
      return skip('SRI script check skipped.', 'No Adyen CDN script tags found.');
    }

    const missing = adyenScripts.filter(hasMissingSriAttributes);
    return missing.length > 0
      ? warn({
          title: `${missing.length} Adyen script ${missing.length === 1 ? 'tag' : 'tags'} missing SRI attributes.`,
          detail:
            'Without SRI, a compromised CDN response can inject malicious JavaScript into checkout.',
          remediation:
            'Add integrity and crossorigin="anonymous" attributes to Adyen CDN script tags.',
          docsUrl: SRI_DOCS_URL,
        })
      : pass('Adyen script tags have SRI attributes.');
  },
});
