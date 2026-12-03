import { readAdyenEndpoint } from '../../../shared/adyen-endpoint.js';
import { defineCheck } from '../../define-check.js';

export const securityIframeReferrerpolicy = defineCheck({
  id: 'security-iframe-referrerpolicy',
  category: 'security',
  description: [
    'Checks whether observed iframes with an Adyen URL have a nonempty `referrerpolicy` attribute. Missing attributes or no Adyen iframes are informational, not findings.',
  ],
  outcomes: { pass: true, info: true },
  run: (payload, { pass, info }) => {
    const adyenIframes = payload.page.iframes.filter(
      (f) => f.src !== undefined && readAdyenEndpoint(f.src) !== null
    );
    if (adyenIframes.length === 0) return info('No Adyen iframes detected.');

    const missing = adyenIframes.filter(
      (f) => f.referrerpolicy === undefined || f.referrerpolicy === ''
    );
    return missing.length === 0
      ? pass('All Adyen iframes have referrerpolicy.')
      : info(
          'Some Adyen iframes are missing referrerpolicy.',
          'Add a referrerpolicy attribute to each Adyen iframe element. See: https://developer.mozilla.org/en-US/docs/Web/HTML/Element/iframe#referrerpolicy'
        );
  },
});
