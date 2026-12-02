/**
SDK identity checks (`sdk-identity`) — SDK presence, integration flavor, import method, bundle
type, analytics, and initialisation count.
*/

import type { ImplementationAttributes } from '../../shared/types.js';
import { isAdyenCheckoutResource } from '../../shared/adyen-endpoint.js';
import { readCheckoutField } from '../../shared/scan-evidence.js';
import { documentationIntegration } from './constants.js';
import { createRegistry } from './registry.js';

const STRINGS = {
  DETECTED_INFO_TITLE: 'Adyen Web SDK detected on this page.',
  DETECTED_FAIL_TITLE: 'Adyen Web SDK was not detected on this page.',
  DETECTED_FAIL_DETAIL:
    'No SDK metadata, Adyen-hosted SDK script, captured or mounted checkout configuration, or checkout analytics SDK fields were found.',
  DETECTED_FAIL_REMEDIATION:
    'Verify that the Adyen Web SDK is loaded and checkout has initialised, then scan again. For npm imports, exposeLibraryMetadata: true can help identify the SDK before checkout is mounted. For CDN imports, confirm that the script URL is from an Adyen-hosted domain.',
  DETECTED_FAIL_URL: 'https://docs.adyen.com/online-payments/build-your-integration/',

  FLAVOR_ANALYTICS_DETAIL: 'Detected from Adyen checkout analytics data.',
  FLAVOR_DROPIN_DETAIL: 'Detected based on Drop-in resource URL patterns.',
  FLAVOR_DROPIN_DOM_DETAIL: 'Detected based on Drop-in DOM element present on the page.',
  FLAVOR_CONFIG_DETAIL:
    'Detected based on checkout config presence (analytics disabled or unavailable).',
  FLAVOR_NO_CHECKOUT_TITLE: 'No active Adyen Web checkout was identified on this page.',
  FLAVOR_NO_CHECKOUT_DETAIL:
    'The Adyen Web SDK JavaScript is loaded, but no Drop-in or Component activity was observed. Navigate to the page where checkout is rendered and scan again.',
  FLAVOR_UNKNOWN_DETAIL:
    'Could not determine the integration flavor from analytics, URL patterns, or page config.',

  IMPORT_METHOD_UNKNOWN_DETAIL:
    'No Adyen-hosted SDK script tag was observed; the import method cannot be verified.',
  IMPORT_METHOD_CDN_DETAIL: 'SDK loaded via <script src> from *.cdn.adyen.com.',
  IMPORT_METHOD_ADYEN_DETAIL: 'SDK loaded via <script src> from *.adyen.com (non-CDN host).',

  BUNDLE_TYPE_CDN_SKIP_TITLE: 'Bundle type check skipped.',
  BUNDLE_TYPE_CDN_SKIP_REASON: 'Not applicable for CDN imports.',
  BUNDLE_TYPE_UNKNOWN_SKIP_TITLE: 'Could not determine bundle type.',
  BUNDLE_TYPE_UNKNOWN_SKIP_REASON: 'AdyenWebMetadata not available.',
  BUNDLE_TYPE_ESLEGACY_SKIP_REASON:
    'Checkout analytics report the es-legacy build, which the NPM auto bundle also uses, and AdyenWebMetadata is not exposed to tell them apart. Set exposeLibraryMetadata: true in your AdyenCheckout configuration to verify the bundle type.',

  BUNDLE_AUTO_NOTICE_TITLE: 'Using the NPM auto bundle.',
  BUNDLE_AUTO_NOTICE_DETAIL:
    'The auto bundle includes all payment methods, increasing bundle size. This is a flexible option if you expect to add new payment methods in the future.',
  BUNDLE_AUTO_NOTICE_REMEDIATION:
    'Consider switching to tree-shakable imports. Instead of importing the entire Adyen Web package, import only the specific payment method components your integration uses. This significantly reduces JavaScript bundle size and improves checkout page load time.',

  BUNDLE_UMD_NOTICE_TITLE: 'Using a self-hosted UMD bundle.',
  BUNDLE_UMD_NOTICE_DETAIL:
    'The UMD bundle registers every payment method component, so the page downloads code for payment methods it never shows.',

  ANALYTICS_SKIP_TITLE: 'Analytics check skipped.',
  ANALYTICS_SKIP_REASON: 'SDK not active on this page.',
  ANALYTICS_PARTIAL_SKIP_REASON: 'Analytics setting could not be verified in partial config.',
  ANALYTICS_INFERRED_SKIP_REASON: 'Analytics setting was only inferred.',
  ANALYTICS_WARN_TITLE: 'Checkout analytics appear to be disabled.',
  ANALYTICS_WARN_DETAIL:
    'Checkout config sets analytics.enabled to false, suppressing component interaction, log, and error events used to understand checkout behavior and diagnose payment issues. Adyen Web v6 still sends initial setup data (including version and build type) and integration flavor.',
  ANALYTICS_WARN_REMEDIATION:
    'Unless intentionally disabled under your data-collection policy, remove analytics.enabled: false to restore checkout interaction and diagnostic events. Analytics are enabled by default; disabling them does not stop the initial setup and integration-flavor requests.',
  ANALYTICS_WARN_URL: 'https://docs.adyen.com/online-payments/analytics-and-data-tracking/',
  ANALYTICS_PASS_TITLE: 'Checkout analytics are not explicitly disabled.',
  ANALYTICS_PASS_DETAIL: 'analytics.enabled is not set to false in checkout config.',

  MULTI_INIT_SKIP_TITLE: 'Initialization count check skipped.',
  MULTI_INIT_SKIP_REASON: 'AdyenCheckout initialization not detected.',
  MULTI_INIT_PASS_TITLE: "AdyenCheckout initialised once during this page's life.",
  MULTI_INIT_WARN_TITLE: "AdyenCheckout initialised multiple times during this page's life.",
  MULTI_INIT_WARN_DETAIL:
    'This is a lifetime count, not a count of concurrent checkouts. SPA navigation or framework re-renders can initialise checkout again after an earlier instance was removed; review whether instances overlap before treating this as a duplicate.',
  MULTI_MOUNT_PASS_TITLE: 'One mounted checkout instance detected.',
  MULTI_MOUNT_WARN_TITLE: 'Multiple distinct checkout instances are currently mounted.',
  MULTI_MOUNT_WARN_DETAIL:
    'Mounted trees expose multiple distinct checkout instances. Components sharing one checkout count once. Unintended overlapping instances can duplicate event listeners and increase resource use.',
  MULTI_INIT_WARN_REMEDIATION:
    'Avoid unintended overlapping checkout instances. Reuse a stable instance for re-renders, and unmount the previous checkout when navigating or replacing it.',
  MULTI_INIT_WARN_URL:
    'https://docs.adyen.com/online-payments/web-best-practices/#handle-web-framework-re-renders',
} as const;

const BUNDLE_AUTO_DOCS = {
  advanced: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Components#add',
  },
  sessions: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Components#create-the-component',
  },
} as const;

const CATEGORY = 'sdk-identity' as const;

export const SDK_IDENTITY_CHECKS = createRegistry(CATEGORY)
  .add('sdk-detected', (_payload, { sdkPresence, info, fail }) =>
    sdkPresence.detected
      ? info(STRINGS.DETECTED_INFO_TITLE)
      : fail(
          STRINGS.DETECTED_FAIL_TITLE,
          STRINGS.DETECTED_FAIL_DETAIL,
          STRINGS.DETECTED_FAIL_REMEDIATION,
          STRINGS.DETECTED_FAIL_URL
        )
  )
  .add('sdk-flavor', (_payload, { attributes, info }) => {
    const { value: flavor, source } = attributes.flavor;

    if (source === 'analytics') {
      return info(`Integration flavor: ${flavor}.`, STRINGS.FLAVOR_ANALYTICS_DETAIL);
    }

    if (source === 'dropin-pattern') {
      return info(`Integration flavor: ${flavor}.`, STRINGS.FLAVOR_DROPIN_DETAIL);
    }

    if (source === 'dropin-dom') {
      return info(`Integration flavor: ${flavor}.`, STRINGS.FLAVOR_DROPIN_DOM_DETAIL);
    }

    if (source === 'checkout-config') {
      return info(`Integration flavor: ${flavor}.`, STRINGS.FLAVOR_CONFIG_DETAIL);
    }

    return source === 'sdk-loaded-no-checkout'
      ? info(STRINGS.FLAVOR_NO_CHECKOUT_TITLE, STRINGS.FLAVOR_NO_CHECKOUT_DETAIL)
      : info(`Integration flavor: ${flavor}.`, STRINGS.FLAVOR_UNKNOWN_DETAIL);
  })
  .add('sdk-import-method', (_payload, { attributes, info }) => {
    const method = attributes.importMethod;

    let detail: string = STRINGS.IMPORT_METHOD_UNKNOWN_DETAIL;
    if (method === 'CDN') {
      detail = STRINGS.IMPORT_METHOD_CDN_DETAIL;
    } else if (method === 'Adyen') {
      detail = STRINGS.IMPORT_METHOD_ADYEN_DETAIL;
    }

    return info(`Import method: ${method}.`, detail);
  })
  .add(
    'sdk-bundle-type',
    (payload, { attributes, skip, notice, pass }) => {
      const { adyenMetadata, scripts } = payload.page;
      const isCdn = scripts.some((s) => isAdyenCheckoutResource(s.src));

      if (isCdn) {
        return skip(STRINGS.BUNDLE_TYPE_CDN_SKIP_TITLE, STRINGS.BUNDLE_TYPE_CDN_SKIP_REASON);
      }

      const metadataBundleType = adyenMetadata?.bundleType;
      const analyticsBuildType = payload.analytics?.sdk.buildType;
      if (adyenMetadata === null && analyticsBuildType === undefined) {
        return skip(
          STRINGS.BUNDLE_TYPE_UNKNOWN_SKIP_TITLE,
          STRINGS.BUNDLE_TYPE_UNKNOWN_SKIP_REASON
        );
      }
      // The auto bundle changes only Core.metadata; analytics keep reporting the es-legacy build.
      if (metadataBundleType === undefined && analyticsBuildType === 'eslegacy') {
        return skip(
          STRINGS.BUNDLE_TYPE_UNKNOWN_SKIP_TITLE,
          STRINGS.BUNDLE_TYPE_ESLEGACY_SKIP_REASON
        );
      }

      const bundleType = metadataBundleType ?? analyticsBuildType ?? 'unknown';
      const documentationUrl = getFlowSensitiveBundleDocumentationUrl(attributes);

      if (bundleType === 'auto') {
        return notice(
          STRINGS.BUNDLE_AUTO_NOTICE_TITLE,
          STRINGS.BUNDLE_AUTO_NOTICE_DETAIL,
          STRINGS.BUNDLE_AUTO_NOTICE_REMEDIATION,
          documentationUrl
        );
      }
      if (bundleType === 'umd') {
        return notice(
          STRINGS.BUNDLE_UMD_NOTICE_TITLE,
          STRINGS.BUNDLE_UMD_NOTICE_DETAIL,
          STRINGS.BUNDLE_AUTO_NOTICE_REMEDIATION,
          documentationUrl
        );
      }

      return pass(`Bundle type "${bundleType}" is optimised.`);
    },
    { noticeImpact: 'low' }
  )
  .add('sdk-analytics', (payload, { sdkPresence, attributes, skip, warn, pass }) => {
    if (!sdkPresence.detected || !attributes.checkoutActivity) {
      return skip(STRINGS.ANALYTICS_SKIP_TITLE, STRINGS.ANALYTICS_SKIP_REASON);
    }

    const analytics = readCheckoutField(payload, 'analyticsEnabled');
    if (analytics.state === 'unobserved') {
      return skip(STRINGS.ANALYTICS_SKIP_TITLE, STRINGS.ANALYTICS_PARTIAL_SKIP_REASON);
    }
    if (analytics.state === 'present' && analytics.source === 'inferred') {
      return skip(STRINGS.ANALYTICS_SKIP_TITLE, STRINGS.ANALYTICS_INFERRED_SKIP_REASON);
    }
    return analytics.state === 'present' && !analytics.value
      ? warn(
          STRINGS.ANALYTICS_WARN_TITLE,
          STRINGS.ANALYTICS_WARN_DETAIL,
          STRINGS.ANALYTICS_WARN_REMEDIATION,
          STRINGS.ANALYTICS_WARN_URL
        )
      : pass(STRINGS.ANALYTICS_PASS_TITLE, STRINGS.ANALYTICS_PASS_DETAIL);
  })
  .add('sdk-multi-init', (payload, { pass, warn, skip }) => {
    const hasMountedCount = payload.page.componentMountCount !== undefined;
    const initCount = payload.page.componentMountCount ?? payload.page.checkoutInitCount;
    if (initCount === undefined || initCount === 0) {
      return skip(STRINGS.MULTI_INIT_SKIP_TITLE, STRINGS.MULTI_INIT_SKIP_REASON);
    }

    if (initCount === 1) {
      return pass(hasMountedCount ? STRINGS.MULTI_MOUNT_PASS_TITLE : STRINGS.MULTI_INIT_PASS_TITLE);
    }
    const title = hasMountedCount ? STRINGS.MULTI_MOUNT_WARN_TITLE : STRINGS.MULTI_INIT_WARN_TITLE;
    return warn(
      `${title} (count: ${initCount})`,
      hasMountedCount ? STRINGS.MULTI_MOUNT_WARN_DETAIL : STRINGS.MULTI_INIT_WARN_DETAIL,
      STRINGS.MULTI_INIT_WARN_REMEDIATION,
      STRINGS.MULTI_INIT_WARN_URL
    );
  })
  .getChecks();

function getFlowSensitiveBundleDocumentationUrl(attributes: ImplementationAttributes): string {
  const flow = attributes.flow.value === 'sessions' ? 'sessions' : 'advanced';
  return BUNDLE_AUTO_DOCS[flow][documentationIntegration(attributes)];
}
