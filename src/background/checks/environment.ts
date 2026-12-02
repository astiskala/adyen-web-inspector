/**
Environment checks (`environment`) — CDN and API environment, region, client key prefix, and
iframe embedding.
*/

import { readCheckoutField } from '../../shared/scan-evidence.js';
import { createRegistry } from './registry.js';

const STRINGS = {
  CDN_SKIP_TITLE: 'CDN environment check skipped.',
  CDN_NO_REQUESTS_SKIP_REASON: 'No Adyen CDN requests detected.',
  CDN_ENV_UNKNOWN_SKIP_REASON: 'Configured environment unknown.',
  CDN_MISMATCH_FAIL_URL:
    'https://docs.adyen.com/online-payments/web-best-practices/#embed-script-and-stylesheet',

  REGION_MISMATCH_SKIP_TITLE: 'CDN region check skipped.',
  REGION_MISMATCH_NO_CDN_SKIP_REASON: 'No live Adyen CDN requests detected.',
  REGION_MISMATCH_NO_CONFIG_SKIP_REASON: 'Configured region unknown.',

  REGION_SKIP_TITLE: 'Region check skipped.',
  REGION_SKIP_REASON: 'Environment is test, which uses a global endpoint.',
  REGION_SOURCE_CONFIG_DETAIL: 'Determined from checkoutConfig.environment.',
  REGION_SOURCE_UNKNOWN_DETAIL: 'No Adyen CDN or API requests captured to determine region.',
  REGION_SOURCE_NETWORK_DETAIL: 'Determined from captured Adyen CDN / API request hostnames.',

  KEY_SKIP_TITLE: 'Key-environment mismatch check skipped.',
  KEY_NO_KEY_SKIP_REASON: 'Client key not detected.',
  KEY_NO_ENV_SKIP_REASON: 'Unable to determine environment.',
  KEY_MISMATCH_FAIL_REMEDIATION:
    'Ensure your client key prefix matches the environment your checkout is configured for. Test client keys (prefixed with test_) must only be used against Adyen test endpoints, and live client keys (prefixed with live_) must only be used against live endpoints. Mixing them causes authentication failures at payment time.',
  KEY_MISMATCH_FAIL_URL: 'https://docs.adyen.com/development-resources/client-side-authentication/',
  KEY_PASS_TITLE: 'Client key prefix matches the API environment.',

  IFRAME_WARN_TITLE: 'Checkout appears to be rendered inside an <iframe>.',
  IFRAME_WARN_DETAIL:
    'Redirect payment flows can fail when checkout runs in an iframe on a different domain from its parent: the frame cannot redirect the top-level page. Embedding checkout can also affect cookies and other payment methods.',
  IFRAME_WARN_REMEDIATION:
    'Render Drop-in or Components in the top-level page for redirect-based payment methods and 3DS. If an iframe is unavoidable, host it on the same domain as its parent. Set redirectFromTopWhenInIframe to true if redirects should navigate the top-level window, and test the return flow.',
  IFRAME_WARN_URL:
    'https://docs.adyen.com/online-payments/web-best-practices/#avoid-iframe-elements',
  IFRAME_PASS_TITLE: 'Checkout is not embedded inside an iframe.',
  IFRAME_TOP_REDIRECT_NOTICE_TITLE:
    'Checkout runs in an iframe with redirectFromTopWhenInIframe enabled.',
  IFRAME_TOP_REDIRECT_NOTICE_DETAIL:
    'The checkout frame is same-origin with its parent, so Adyen Web redirects the top-level window for redirect payment methods. An iframe sandbox without allow-top-navigation can still block that navigation, and cookies or storage in the frame may be partitioned.',
  IFRAME_TOP_REDIRECT_UNKNOWN_NOTICE_DETAIL:
    'Adyen Web redirects the top-level window only when the checkout frame is same-origin with its parent; otherwise it redirects the frame itself. The inspector could not tell which applies here.',
  IFRAME_TOP_REDIRECT_CROSS_ORIGIN_WARN_TITLE:
    'Checkout runs in a cross-origin iframe, where redirectFromTopWhenInIframe has no effect.',
  IFRAME_TOP_REDIRECT_CROSS_ORIGIN_WARN_DETAIL:
    'Adyen Web redirects the top-level window only when the checkout frame is same-origin with its parent. Here the parent is on another origin, so redirect payment methods and 3DS redirects navigate the frame instead of the page.',
  IFRAME_TOP_REDIRECT_NOTICE_REMEDIATION:
    'Test redirect payment methods and 3DS end to end in this embedded setup, including the return to your checkout. Prefer rendering checkout in the top-level page where possible.',

  REGION_MISMATCH_WARN_TITLE: 'CDN region does not match configured region.',
  REGION_MISMATCH_WARN_DETAIL:
    "The Adyen Web script and stylesheet load from another region's CDN. Adyen Web still sends API calls and loads images and translations from the region its environment option selects, so payments are unaffected, but shoppers fetch the SDK from a distant region, which adds latency and sends their requests outside your data-residency region.",
  REGION_MISMATCH_WARN_REMEDIATION:
    'Load the script and stylesheet from the CDN origin of your configured region. For example, if your environment is live-us, load them from checkoutshopper-live-us.cdn.adyen.com; for live (EU), use checkoutshopper-live.cdn.adyen.com.',
} as const;

const CATEGORY = 'environment' as const;

export const ENVIRONMENT_CHECKS = createRegistry(CATEGORY)
  .add('env-cdn-mismatch', (_payload, { attributes, skip, pass, fail }) => {
    const cdnEnvironment = attributes.environment.cdn;
    if (cdnEnvironment === null) {
      return skip(STRINGS.CDN_SKIP_TITLE, STRINGS.CDN_NO_REQUESTS_SKIP_REASON);
    }

    const configuredEnvironment = attributes.environment.value;
    if (configuredEnvironment === null) {
      return skip(STRINGS.CDN_SKIP_TITLE, STRINGS.CDN_ENV_UNKNOWN_SKIP_REASON);
    }

    return (cdnEnvironment === 'test') === (configuredEnvironment === 'test')
      ? pass(`CDN environment matches configured environment (${configuredEnvironment}).`)
      : fail(
          `CDN environment (${cdnEnvironment}) does not match configured environment (${configuredEnvironment}).`,
          `Assets are being loaded from the Adyen ${cdnEnvironment} CDN, but the checkout is configured for ${configuredEnvironment}. This mismatch can cause subtle failures such as mismatched locale files, component versions, or payment method availability.`,
          `Ensure your checkoutConfig.environment matches the CDN you are loading assets from. If you intend to use the ${configuredEnvironment} environment, update your script and stylesheet URLs to use the corresponding ${configuredEnvironment} CDN origin.`,
          STRINGS.CDN_MISMATCH_FAIL_URL
        );
  })
  .add(
    'env-region-mismatch',
    (_payload, { attributes, skip, pass, warn }) => {
      const cdnRegion = attributes.region.cdn;
      if (cdnRegion === 'unknown') {
        return skip(STRINGS.REGION_MISMATCH_SKIP_TITLE, STRINGS.REGION_MISMATCH_NO_CDN_SKIP_REASON);
      }

      const configuredRegion = attributes.region.value;
      if (configuredRegion === 'unknown') {
        return skip(
          STRINGS.REGION_MISMATCH_SKIP_TITLE,
          STRINGS.REGION_MISMATCH_NO_CONFIG_SKIP_REASON
        );
      }

      return cdnRegion === configuredRegion
        ? pass(`CDN region matches configured region (${configuredRegion}).`)
        : warn(
            `${STRINGS.REGION_MISMATCH_WARN_TITLE} (${cdnRegion} vs ${configuredRegion})`,
            STRINGS.REGION_MISMATCH_WARN_DETAIL,
            STRINGS.REGION_MISMATCH_WARN_REMEDIATION,
            STRINGS.CDN_MISMATCH_FAIL_URL
          );
    },
    { warnImpact: 'low' }
  )
  .add('env-region', (_payload, { attributes, skip, info }) => {
    if (attributes.environment.value === 'test') {
      return skip(STRINGS.REGION_SKIP_TITLE, STRINGS.REGION_SKIP_REASON);
    }

    const { value: region, source } = attributes.region;
    let detail: string = STRINGS.REGION_SOURCE_NETWORK_DETAIL;
    if (source === 'config') {
      detail = STRINGS.REGION_SOURCE_CONFIG_DETAIL;
    } else if (source === 'unknown') {
      detail = STRINGS.REGION_SOURCE_UNKNOWN_DETAIL;
    }

    return info(`Region: ${region}.`, detail);
  })
  .add('env-key-mismatch', (payload, { attributes, skip, fail, pass }) => {
    if (readCheckoutField(payload, 'clientKey').state !== 'present') {
      return skip(STRINGS.KEY_SKIP_TITLE, STRINGS.KEY_NO_KEY_SKIP_REASON);
    }

    const { clientKey: environmentFromKey, network: environmentFromRequests } =
      attributes.environment;

    if (environmentFromKey === null || environmentFromRequests === null) {
      return skip(STRINGS.KEY_SKIP_TITLE, STRINGS.KEY_NO_ENV_SKIP_REASON);
    }

    return (environmentFromKey === 'test') === (environmentFromRequests === 'test')
      ? pass(STRINGS.KEY_PASS_TITLE)
      : fail(
          `Client key prefix (${environmentFromKey}) does not match API endpoint environment (${environmentFromRequests}).`,
          `Using a ${environmentFromKey} client key against a ${environmentFromRequests} endpoint will cause authentication errors.`,
          STRINGS.KEY_MISMATCH_FAIL_REMEDIATION,
          STRINGS.KEY_MISMATCH_FAIL_URL
        );
  })
  .add('env-not-iframe', (payload, { pass, warn, notice }) => {
    if (payload.page.checkoutInIframe) {
      const topRedirect = readCheckoutField(payload, 'redirectFromTopWhenInIframe');
      if (topRedirect.state !== 'present' || !topRedirect.value) {
        return warn(
          STRINGS.IFRAME_WARN_TITLE,
          STRINGS.IFRAME_WARN_DETAIL,
          STRINGS.IFRAME_WARN_REMEDIATION,
          STRINGS.IFRAME_WARN_URL
        );
      }
      if (payload.page.isParentSameOrigin === false) {
        return warn(
          STRINGS.IFRAME_TOP_REDIRECT_CROSS_ORIGIN_WARN_TITLE,
          STRINGS.IFRAME_TOP_REDIRECT_CROSS_ORIGIN_WARN_DETAIL,
          STRINGS.IFRAME_WARN_REMEDIATION,
          STRINGS.IFRAME_WARN_URL
        );
      }
      return notice(
        STRINGS.IFRAME_TOP_REDIRECT_NOTICE_TITLE,
        payload.page.isParentSameOrigin === true
          ? STRINGS.IFRAME_TOP_REDIRECT_NOTICE_DETAIL
          : STRINGS.IFRAME_TOP_REDIRECT_UNKNOWN_NOTICE_DETAIL,
        STRINGS.IFRAME_TOP_REDIRECT_NOTICE_REMEDIATION,
        STRINGS.IFRAME_WARN_URL
      );
    }

    return pass(STRINGS.IFRAME_PASS_TITLE);
  })
  .getChecks();
