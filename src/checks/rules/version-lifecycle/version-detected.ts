import type { SdkVersionSource } from '../../../shared/types.js';
import { defineCheck } from '../../define-check.js';

const SOURCE_DETAILS: Readonly<Record<SdkVersionSource, string>> = {
  metadata: 'Read from AdyenWebMetadata exposed by the SDK.',
  analytics: 'Read from Adyen checkout analytics data.',
  'script-url': 'Read from an Adyen CDN script URL.',
  'request-url': 'Read from an Adyen CDN request URL.',
  bundle:
    'Read from same-origin bundle source; this heuristic can match a version string that is not the running SDK.',
};

export const versionDetected = defineCheck({
  id: 'version-detected',
  category: 'version-lifecycle',
  description: [
    'Warns when the running version could not be identified. Otherwise reports the version and, when known, what established it: SDK metadata, analytics, an Adyen SDK URL, or text in a same-origin bundle. The npm registry version is not the running version.',
  ],
  outcomes: { info: true, warn: 'medium' },
  run: (payload, { info, warn }) => {
    const { detected, source } = payload.versionInfo;
    if (detected === null || detected === '') {
      return warn({
        title: 'Could not determine the adyen-web SDK version.',
        detail:
          'Without version detection, version freshness checks cannot run and outdated SDK versions may go unnoticed.',
        remediation:
          'Enable the exposeLibraryMetadata option in your AdyenCheckout configuration, or load the SDK from a versioned CDN URL. Without version information, the inspector cannot compare your SDK against the latest release and version-dependent checks will be skipped.',
        docsUrl:
          'https://docs.adyen.com/online-payments/build-your-integration/#expose-library-metadata',
      });
    }
    return info(
      `Detected adyen-web version: ${detected}.`,
      source === undefined ? undefined : SOURCE_DETAILS[source]
    );
  },
});
