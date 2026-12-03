import { defineCheck } from '../../define-check.js';

const SKIPPED = 'CDN environment check skipped.';

export const environmentCdnMismatch = defineCheck({
  id: 'env-cdn-mismatch',
  category: 'environment',
  description: [
    'Fails when the environment of the Adyen-hosted SDK assets and the checkout environment disagree on whether the environment is test or live. Live regions are compared by a [separate check](#env-region-mismatch). Skips if either environment is unknown.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (_payload, { attributes, skip, unverified, pass, fail }) => {
    const cdnEnvironment = attributes.environment.cdn;
    if (cdnEnvironment === null) {
      return skip(SKIPPED, 'No Adyen-hosted SDK scripts or stylesheets detected.');
    }

    const configuredEnvironment = attributes.environment.value;
    if (configuredEnvironment === null) {
      return unverified(SKIPPED, 'Configured environment unknown.');
    }

    return (cdnEnvironment === 'test') === (configuredEnvironment === 'test')
      ? pass(`CDN environment matches configured environment (${configuredEnvironment}).`)
      : fail({
          title: `CDN environment (${cdnEnvironment}) does not match configured environment (${configuredEnvironment}).`,
          observed: `Assets from the Adyen ${cdnEnvironment} CDN; checkout configured for ${configuredEnvironment}`,
          detail:
            "Adyen's best practices say to embed the script and stylesheet from URLs that match the environment configured for Drop-in or Components.",
          remediation: `Load the script and stylesheet from the CDN origin that matches the environment option in your AdyenCheckout configuration. If you intend to use the ${configuredEnvironment} environment, update your script and stylesheet URLs to the ${configuredEnvironment} CDN origin.`,
          docsUrl:
            'https://docs.adyen.com/online-payments/web-best-practices/#embed-script-and-stylesheet',
        });
  },
});
