import { defineCheck } from '../../define-check.js';

const SKIPPED = 'CDN environment check skipped.';

export const environmentCdnMismatch = defineCheck({
  id: 'env-cdn-mismatch',
  category: 'environment',
  description: [
    'Fails when the environment of the Adyen-hosted SDK assets and the checkout environment disagree on test vs. live. Live regions are compared by a [separate check](#env-region-mismatch). Skips if either environment is unknown.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (_payload, { attributes, skip, pass, fail }) => {
    const cdnEnvironment = attributes.environment.cdn;
    if (cdnEnvironment === null) {
      return skip(SKIPPED, 'No Adyen CDN requests detected.');
    }

    const configuredEnvironment = attributes.environment.value;
    if (configuredEnvironment === null) {
      return skip(SKIPPED, 'Configured environment unknown.');
    }

    return (cdnEnvironment === 'test') === (configuredEnvironment === 'test')
      ? pass(`CDN environment matches configured environment (${configuredEnvironment}).`)
      : fail({
          title: `CDN environment (${cdnEnvironment}) does not match configured environment (${configuredEnvironment}).`,
          detail: `Assets are being loaded from the Adyen ${cdnEnvironment} CDN, but the checkout is configured for ${configuredEnvironment}. This mismatch can cause subtle failures such as mismatched locale files, component versions, or payment method availability.`,
          remediation: `Ensure your checkoutConfig.environment matches the CDN you are loading assets from. If you intend to use the ${configuredEnvironment} environment, update your script and stylesheet URLs to use the corresponding ${configuredEnvironment} CDN origin.`,
          docsUrl:
            'https://docs.adyen.com/online-payments/web-best-practices/#embed-script-and-stylesheet',
        });
  },
});
