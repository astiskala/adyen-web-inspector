import { defineCheck } from '../../define-check.js';

export const sdkDetected = defineCheck({
  id: 'sdk-detected',
  category: 'sdk-identity',
  description: [
    'Reports `info` when the page shows SDK metadata, an Adyen-hosted SDK asset, captured or mounted checkout options, or SDK fields in checkout analytics. Asks for manual verification without any of these signals, because the scan cannot tell a page without the SDK from an SDK it did not observe. Inferred options alone do not count, and SDK presence need not mean checkout is mounted.',
  ],
  outcomes: { info: true, notice: 'manual' },
  run: (_payload, { sdkPresence, info, notice }) =>
    sdkPresence.detected
      ? info('Adyen Web SDK detected on this page.')
      : notice({
          title: 'Adyen Web SDK was not detected on this page.',
          detail:
            'No SDK metadata, Adyen-hosted SDK script, captured or mounted checkout configuration, or checkout analytics SDK fields were found.',
          remediation:
            'Verify that the Adyen Web SDK is loaded and checkout has initialized, then scan again. For npm imports, Adyen Web exposes its metadata once AdyenCheckout is created, unless exposeLibraryMetadata is set to false. For CDN imports, confirm that the script URL is from an Adyen-hosted domain.',
          docsUrl: 'https://docs.adyen.com/online-payments/build-your-integration/',
        }),
});
