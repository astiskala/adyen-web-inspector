import type { ImplementationAttributes } from '../../../shared/types.js';
import { defineCheck } from '../../define-check.js';

const SOURCE_DETAILS: Readonly<Record<ImplementationAttributes['region']['source'], string>> = {
  config: 'Determined from the environment option in checkout configuration.',
  network: 'Determined from captured Adyen CDN / API request hostnames.',
  unknown: 'No Adyen CDN or API requests captured to determine region.',
};

export const environmentRegion = defineCheck({
  id: 'env-region',
  category: 'environment',
  description: [
    'Reports the live region from configuration or observed network evidence, or Unknown if neither establishes it. Skips for the test environment, which uses global endpoints.',
  ],
  outcomes: { info: true, skip: true },
  run: (_payload, { attributes, skip, info }) => {
    if (attributes.environment.value === 'test') {
      return skip('Region check skipped.', 'Environment is test, which uses a global endpoint.');
    }
    const { value: region, source } = attributes.region;
    return info(`Region: ${region}.`, SOURCE_DETAILS[source]);
  },
});
