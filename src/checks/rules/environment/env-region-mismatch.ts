import { defineCheck } from '../../define-check.js';

const SKIPPED = 'CDN region check skipped.';

export const environmentRegionMismatch = defineCheck({
  id: 'env-region-mismatch',
  category: 'environment',
  description: [
    'Warns at low impact when the Adyen CDN region differs from the checkout region, for latency and data-residency review. A regionless live CDN host means EU. Skips if either region is unknown.',
  ],
  outcomes: { pass: true, warn: { impact: 'low', certainty: 'confirmed' }, skip: true },
  run: (_payload, { attributes, skip, unverified, pass, warn }) => {
    const cdnRegion = attributes.region.cdn;
    if (cdnRegion === 'unknown') {
      return skip(SKIPPED, 'No live Adyen CDN requests detected.');
    }

    const configuredRegion = attributes.region.value;
    if (configuredRegion === 'unknown') {
      return unverified(SKIPPED, 'Configured region unknown.');
    }

    return cdnRegion === configuredRegion
      ? pass(`CDN region matches configured region (${configuredRegion}).`)
      : warn({
          title: `CDN region (${cdnRegion}) does not match configured region (${configuredRegion}).`,
          detail:
            "The Adyen Web script and stylesheet load from another region's CDN. Adyen Web still sends API calls and loads images and translations from the region that its environment option selects, so payments are unaffected. However, shoppers fetch the SDK from a distant region. This adds latency and sends their requests outside your data-residency region.",
          remediation:
            'Load the script and stylesheet from the CDN origin of your configured region. For example, if your environment is live-us, load them from checkoutshopper-live-us.cdn.adyen.com; for live (EU), use checkoutshopper-live.cdn.adyen.com.',
          docsUrl:
            'https://docs.adyen.com/online-payments/web-best-practices/#embed-script-and-stylesheet',
        });
  },
});
