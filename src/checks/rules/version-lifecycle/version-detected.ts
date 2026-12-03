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
    'Warns when the running version cannot be identified. Otherwise reports the version and, when known, what established it: SDK metadata, analytics, an Adyen SDK URL, or text in a same-origin bundle. The npm registry version is not the running version.',
  ],
  outcomes: { info: true, warn: 'medium' },
  run: (payload, { info, warn }) => {
    const { detected, source } = payload.versionInfo;
    if (detected === null || detected === '') {
      return warn({
        title: 'Cannot determine the Adyen Web version.',
        detail:
          'Without a detected version, the Inspector cannot compare Adyen Web against the latest release and skips version-dependent checks. An outdated version can go unnoticed.',
        remediation:
          'Set exposeLibraryMetadata to true in your AdyenCheckout configuration, or load Adyen Web from a versioned CDN URL.',
        docsUrl: 'https://docs.adyen.com/online-payments/build-your-integration/',
      });
    }
    return info(
      `Detected Adyen Web version: ${detected}.`,
      source === undefined ? undefined : SOURCE_DETAILS[source]
    );
  },
});
