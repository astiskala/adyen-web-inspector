import type { ImplementationAttributes } from '../../../shared/types.js';
import { defineCheck } from '../../define-check.js';

type FlavorSource = ImplementationAttributes['flavor']['source'];

const SOURCE_DETAILS: Partial<Record<FlavorSource, string>> = {
  analytics: 'Detected from Adyen checkout analytics data.',
  'dropin-pattern': 'Detected based on Drop-in resource URL patterns.',
  'dropin-dom': 'Detected based on Drop-in DOM element present on the page.',
  'checkout-config':
    'Detected based on checkout configuration presence (analytics disabled or unavailable).',
};

export const sdkFlavor = defineCheck({
  id: 'sdk-flavor',
  category: 'sdk-identity',
  description: [
    'Reports Drop-in, Components, Custom, or Unknown from checkout analytics and browser signals such as Drop-in markup and observed checkout options. An SDK loaded without checkout activity is not enough to identify the flavor.',
  ],
  outcomes: { info: true },
  run: (_payload, { attributes, info }) => {
    const { value: flavor, source } = attributes.flavor;
    return source === 'sdk-loaded-no-checkout'
      ? info(
          'No active Adyen Web checkout was identified on this page.',
          'The Adyen Web SDK JavaScript is loaded, but no Drop-in or Components activity was observed. Go to the page where checkout is rendered and scan again.'
        )
      : info(
          `Integration flavor: ${flavor}.`,
          SOURCE_DETAILS[source] ??
            'Cannot determine the integration flavor from analytics, URL patterns, or checkout configuration.'
        );
  },
});
