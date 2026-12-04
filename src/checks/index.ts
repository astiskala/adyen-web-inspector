/**
Every rule the inspector runs, and the one way to run them: the Scan's conclusions are drawn
once from the payload and shared by all. Each rule lives in `rules/<category>/<id>.ts`; the
check catalog (docs/architecture/check-catalog.md) is generated from them.
*/

import { readImplementationAttributes } from '../shared/implementation-attributes.js';
import { detectSdkPresence } from '../shared/sdk-presence.js';
import { hasCapturedCheckoutConfig } from '../shared/scan-evidence.js';
import type { Check, CheckResult, ScanConclusions, ScanPayload } from '../shared/types.js';
import type { DefinedCheck } from './define-check.js';
import { authClientKey } from './rules/auth/auth-client-key.js';
import { authClientKeyRejected } from './rules/auth/auth-client-key-rejected.js';
import { authCountryCode } from './rules/auth/auth-country-code.js';
import { authLocale } from './rules/auth/auth-locale.js';
import { callbackActionsPattern } from './rules/callbacks/callback-actions-pattern.js';
import { callbackBeforeSubmit } from './rules/callbacks/callback-before-submit.js';
import { callbackCustomPayButtonCompatibility } from './rules/callbacks/callback-custom-pay-button-compatibility.js';
import { callbackMultipleSubmissions } from './rules/callbacks/callback-multiple-submissions.js';
import { callbackOnAdditionalDetails } from './rules/callbacks/callback-on-additional-details.js';
import { callbackOnError } from './rules/callbacks/callback-on-error.js';
import { callbackOnPaymentCompleted } from './rules/callbacks/callback-on-payment-completed.js';
import { callbackOnPaymentFailed } from './rules/callbacks/callback-on-payment-failed.js';
import { callbackOnSubmit } from './rules/callbacks/callback-on-submit.js';
import { callbackOnSubmitFiltering } from './rules/callbacks/callback-on-submit-filtering.js';
import { callbackOnSubmitStateData } from './rules/callbacks/callback-on-submit-state-data.js';
import { callbackOnSubmitStateDataFields } from './rules/callbacks/callback-on-submit-state-data-fields.js';
import { flowType } from './rules/callbacks/flow-type.js';
import { environmentCdnMismatch } from './rules/environment/env-cdn-mismatch.js';
import { environmentKeyMismatch } from './rules/environment/env-key-mismatch.js';
import { environmentNotIframe } from './rules/environment/env-not-iframe.js';
import { environmentRegion } from './rules/environment/env-region.js';
import { environmentRegionMismatch } from './rules/environment/env-region-mismatch.js';
import { riskCardHolderName } from './rules/risk/risk-card-holder-name.js';
import { riskDfIframe } from './rules/risk/risk-df-iframe.js';
import { riskModuleNotDisabled } from './rules/risk/risk-module-not-disabled.js';
import { sdkAnalytics } from './rules/sdk-identity/sdk-analytics.js';
import { sdkBundleType } from './rules/sdk-identity/sdk-bundle-type.js';
import { sdkDetected } from './rules/sdk-identity/sdk-detected.js';
import { sdkErrors } from './rules/sdk-identity/sdk-errors.js';
import { sdkFlavor } from './rules/sdk-identity/sdk-flavor.js';
import { sdkImportMethod } from './rules/sdk-identity/sdk-import-method.js';
import { sdkMultiInit } from './rules/sdk-identity/sdk-multi-init.js';
import { stylingCssCustomProperties } from './rules/sdk-identity/styling-css-custom-props.js';
import { securityApiKeyExposed } from './rules/security/security-api-key-exposed.js';
import { securityCspConnectSource } from './rules/security/security-csp-connect-src.js';
import { securityCspFormAction } from './rules/security/security-csp-form-action.js';
import { securityCspFrameAncestors } from './rules/security/security-csp-frame-ancestors.js';
import { securityCspFrameSource } from './rules/security/security-csp-frame-src.js';
import { securityCspImgSource } from './rules/security/security-csp-img-src.js';
import { securityCspPresent } from './rules/security/security-csp-present.js';
import { securityCspReporting } from './rules/security/security-csp-reporting.js';
import { securityCspScriptSource } from './rules/security/security-csp-script-src.js';
import { securityHsts } from './rules/security/security-hsts.js';
import { securityHttps } from './rules/security/security-https.js';
import { securityReferrerPolicy } from './rules/security/security-referrer-policy.js';
import { securitySriCss } from './rules/security/security-sri-css.js';
import { securitySriScript } from './rules/security/security-sri-script.js';
import { securityXContentType } from './rules/security/security-x-content-type.js';
import { securityXssProtection } from './rules/security/security-xss-protection.js';
import { walletApplePayContext } from './rules/wallets/wallet-apple-pay-context.js';
import { walletApplePayDomain } from './rules/wallets/wallet-apple-pay-domain.js';
import { walletApplePayScript } from './rules/wallets/wallet-apple-pay-script.js';
import { walletButtonShown } from './rules/wallets/wallet-button-shown.js';
import { walletCspBlocked } from './rules/wallets/wallet-csp-blocked.js';
import { walletGooglePayContext } from './rules/wallets/wallet-google-pay-context.js';
import { walletGooglePayOpenerPolicy } from './rules/wallets/wallet-google-pay-opener-policy.js';
import { walletGooglePayScript } from './rules/wallets/wallet-google-pay-script.js';
import { thirdPartyAdPixels } from './rules/third-party/3p-ad-pixels.js';
import { thirdPartyCookiebotAutoBlocking } from './rules/third-party/3p-cookiebot-auto-blocking.js';
import { thirdPartyNoSri } from './rules/third-party/3p-no-sri.js';
import { thirdPartySessionReplay } from './rules/third-party/3p-session-replay.js';
import { thirdPartyTagManager } from './rules/third-party/3p-tag-manager.js';
import { upliftCobadgedVersion } from './rules/version-lifecycle/uplift-cobadged-version.js';
import { v6DeprecatedCallbacks } from './rules/version-lifecycle/v6-deprecated-callbacks.js';
import { v6DeprecatedProperties } from './rules/version-lifecycle/v6-deprecated-properties.js';
import { versionDetected } from './rules/version-lifecycle/version-detected.js';
import { versionLatest } from './rules/version-lifecycle/version-latest.js';

/**
Every rule, in the order scan results, views, and reports list them.
*/
export const ALL_CHECKS: readonly DefinedCheck[] = [
  sdkDetected,
  sdkFlavor,
  sdkImportMethod,
  sdkBundleType,
  sdkAnalytics,
  sdkMultiInit,
  sdkErrors,
  versionDetected,
  versionLatest,
  upliftCobadgedVersion,
  environmentCdnMismatch,
  environmentRegionMismatch,
  environmentRegion,
  environmentKeyMismatch,
  environmentNotIframe,
  authClientKey,
  authClientKeyRejected,
  authCountryCode,
  authLocale,
  flowType,
  callbackOnSubmit,
  callbackOnSubmitFiltering,
  callbackOnSubmitStateData,
  callbackOnSubmitStateDataFields,
  callbackOnAdditionalDetails,
  callbackOnPaymentCompleted,
  callbackOnPaymentFailed,
  callbackOnError,
  callbackBeforeSubmit,
  callbackActionsPattern,
  callbackMultipleSubmissions,
  callbackCustomPayButtonCompatibility,
  riskDfIframe,
  riskModuleNotDisabled,
  riskCardHolderName,
  securityHttps,
  securitySriScript,
  securitySriCss,
  securityReferrerPolicy,
  securityXContentType,
  securityXssProtection,
  securityHsts,
  securityApiKeyExposed,
  securityCspPresent,
  securityCspScriptSource,
  securityCspFrameSource,
  securityCspConnectSource,
  securityCspImgSource,
  securityCspFormAction,
  securityCspFrameAncestors,
  securityCspReporting,
  walletApplePayContext,
  walletApplePayScript,
  walletApplePayDomain,
  walletGooglePayContext,
  walletGooglePayScript,
  walletGooglePayOpenerPolicy,
  walletCspBlocked,
  walletButtonShown,
  thirdPartyTagManager,
  thirdPartySessionReplay,
  thirdPartyAdPixels,
  thirdPartyNoSri,
  thirdPartyCookiebotAutoBlocking,
  stylingCssCustomProperties,
  v6DeprecatedProperties,
  v6DeprecatedCallbacks,
];

interface CheckRun {
  readonly conclusions: ScanConclusions;
  readonly results: CheckResult[];
}

/**
Concludes SDK presence and the implementation attributes from the payload
once, then runs each check with that same record.
*/
export function runChecks(payload: ScanPayload, checks: readonly Check[]): CheckRun {
  const conclusions: ScanConclusions = {
    sdkPresence: detectSdkPresence(payload, hasCapturedCheckoutConfig(payload.page)),
    attributes: readImplementationAttributes(payload),
  };
  return { conclusions, results: checks.map((check) => check.run(payload, conclusions)) };
}
