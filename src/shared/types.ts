/**
Core type definitions shared across all extension components.
This module does not depend on any implementation layer.
*/

// ─── Severity ────────────────────────────────────────────────────────────────

export type Severity = 'pass' | 'warn' | 'fail' | 'notice' | 'info' | 'skip';
export type CheckImpact = 'high' | 'medium' | 'low' | 'manual';
/**
How sure a scan is of an issue: `confirmed` when the evidence shows what the
finding states, `suspected` when the finding is inferred, for example from
reading callback source, and needs checking before anyone acts on it.
*/
export type Certainty = 'confirmed' | 'suspected';

/**
Stable rule IDs as used in scan results, JSON exports, and check catalog anchors.
*/
export interface CheckIdsByCategory {
  readonly 'sdk-identity':
    | 'sdk-detected'
    | 'sdk-flavor'
    | 'sdk-import-method'
    | 'sdk-bundle-type'
    | 'sdk-analytics'
    | 'sdk-multi-init'
    | 'sdk-errors'
    | 'styling-css-custom-props';
  readonly 'version-lifecycle':
    | 'version-detected'
    | 'version-latest'
    | 'uplift-cobadged-version'
    | 'v6-deprecated-properties'
    | 'v6-deprecated-callbacks';
  readonly environment:
    | 'env-region'
    | 'env-cdn-mismatch'
    | 'env-region-mismatch'
    | 'env-key-mismatch'
    | 'env-not-iframe';
  readonly auth:
    'auth-client-key' | 'auth-client-key-rejected' | 'auth-country-code' | 'auth-locale';
  readonly callbacks:
    | 'flow-type'
    | 'callback-on-submit'
    | 'callback-on-submit-filtering'
    | 'callback-on-submit-state-data'
    | 'callback-on-submit-state-data-fields'
    | 'callback-on-additional-details'
    | 'callback-on-payment-completed'
    | 'callback-on-payment-failed'
    | 'callback-on-error'
    | 'callback-before-submit'
    | 'callback-actions-pattern'
    | 'callback-multiple-submissions'
    | 'callback-custom-pay-button-compatibility';
  readonly risk: 'risk-df-iframe' | 'risk-module-not-disabled' | 'risk-card-holder-name';
  readonly security:
    | 'security-https'
    | 'security-sri-script'
    | 'security-sri-css'
    | 'security-csp-present'
    | 'security-csp-script-src'
    | 'security-csp-frame-src'
    | 'security-csp-connect-src'
    | 'security-csp-img-src'
    | 'security-csp-form-action'
    | 'security-csp-frame-ancestors'
    | 'security-csp-reporting'
    | 'security-referrer-policy'
    | 'security-x-content-type'
    | 'security-xss-protection'
    | 'security-hsts'
    | 'security-api-key-exposed';
  readonly wallets:
    | 'wallet-apple-pay-context'
    | 'wallet-apple-pay-script'
    | 'wallet-apple-pay-domain'
    | 'wallet-google-pay-context'
    | 'wallet-google-pay-script'
    | 'wallet-google-pay-opener-policy'
    | 'wallet-csp-blocked'
    | 'wallet-button-shown';
  readonly 'third-party':
    | '3p-tag-manager'
    | '3p-session-replay'
    | '3p-ad-pixels'
    | '3p-no-sri'
    | '3p-cookiebot-auto-blocking';
}

export type CheckCategory = keyof CheckIdsByCategory;
export type CheckId = CheckIdsByCategory[CheckCategory];

// ─── Check Result ─────────────────────────────────────────────────────────────

export interface CheckResult {
  readonly id: CheckId;
  readonly category: CheckCategory;
  readonly severity: Severity;
  readonly impact?: CheckImpact;
  /**
  One-sentence plain-language finding visible to all users.
  */
  readonly title: string;
  /**
  Optional technical detail, shown on expansion.
  */
  readonly detail?: string;
  /**
  Optional remediation guidance, sometimes with an example.
  */
  readonly remediation?: string;
  /**
  Optional reference link (Adyen or other relevant documentation).
  */
  readonly docsUrl?: string;
  /**
  The value the finding rests on, as the scan observed it.
  */
  readonly observed?: string;
  /**
  On a warning: how sure its rule is of it. Other issues take their certainty from their severity.
  */
  readonly certainty?: Certainty;
  /**
  On a skip: the scan lacked the evidence to decide, so the check may still
  apply. A skip without it does not apply to this integration.
  */
  readonly unverified?: true;
}

// ─── Check Interface ──────────────────────────────────────────────────────────

export interface Check {
  readonly id: CheckId;
  readonly category: CheckCategory;
  run: (payload: ScanPayload, conclusions: ScanConclusions) => CheckResult;
}

/**
What the scan assessment concludes from a scan payload before any check
runs. It is derived once per scan, and every check reads the same record.
*/
export type ScanConclusions = Pick<ScanResult, 'sdkPresence' | 'attributes'>;

// ─── SDK Metadata (from window.AdyenWebMetadata) ─────────────────────────────

export interface AdyenWebMetadata {
  readonly version?: string;
  /**
  For example, 'auto', 'umd', or 'esm'.
  */
  readonly bundleType?: string;
  readonly variants?: string[];
}

// ─── Analytics Data (from checkout analytics POST bodies) ─────────────────────

/**
SDK fields Adyen Web reports in its checkout analytics setup and event bodies.
*/
export interface AnalyticsData {
  /**
  Integration flavor reported by the SDK: 'dropin', 'components', or 'custom'.
  */
  readonly flavor?: string;
  /**
  SDK version string, e.g. '6.31.1'.
  */
  readonly version?: string;
  /**
  Build type, e.g. 'esm', 'eslegacy', 'umd'.
  */
  readonly buildType?: string;
  /**
  Channel, e.g. 'Web'.
  */
  readonly channel?: string;
  /**
  Platform, e.g. 'Web'.
  */
  readonly platform?: string;
  /**
  Locale, e.g. 'en-US'.
  */
  readonly locale?: string;
  /**
  Session ID — presence indicates Sessions integration flow.
  */
  readonly sessionId?: string;
}

// ─── Page Extraction Result ───────────────────────────────────────────────────

export interface ScriptTag {
  readonly src: string;
  readonly integrity?: string;
  readonly crossorigin?: string;
  readonly blockingMode?: string;
  /**
  The script's nonce, read from the element because browsers hide the attribute, to match CSP nonce sources.
  */
  readonly nonce?: string;
}

export interface LinkTag {
  readonly href: string;
  readonly rel: string;
  readonly integrity?: string;
  readonly crossorigin?: string;
}

export interface IframeInfo {
  readonly name?: string;
  readonly src?: string;
}

export interface ObservedRequest {
  readonly url: string;
  readonly initiatorType?: string;
  /**
  HTTP status from Resource Timing; absent when the browser does not expose it.
  */
  readonly responseStatus?: number;
}

/**
CSS styling information detected on the page for Adyen components.
*/
export interface AdyenStyleInfo {
  /**
  Number of non-Adyen CSS rules targeting .adyen-checkout__* selectors (class overrides).
  */
  readonly classOverrideCount: number;
  /**
  Sample selectors that override Adyen classes (up to 5).
  */
  readonly classOverrideSelectors: readonly string[];
  /**
  Number of CSS rules setting --adyen-sdk-* custom properties.
  */
  readonly customPropertyCount: number;
}

/**
Options captured directly from AdyenCheckout or component calls.
*/
export interface CapturedCheckoutOptions {
  readonly options: CheckoutConfig;
  /**
  True when AdyenCheckout's options were captured whole, so options missing from them are absent.
  */
  readonly complete: boolean;
}

/**
The partial signal an inferred configuration value was read from.
*/
export type InferenceSignal = 'adyen-request' | 'page-json';

/**
A component's latest analytics `rendered` event that reported its pay button.
*/
export interface RenderedComponent {
  /**
  Component type, such as `paypal`, `scheme`, or `dropin`.
  */
  readonly type: string;
  /**
  The showPayButton value the component rendered with, after inheriting AdyenCheckout's.
  */
  readonly showPayButton: boolean;
}

/**
Something Adyen Web reported going wrong in its analytics: an error event, or a payment
method script it gave up loading.
*/
export interface ReportedError {
  /**
  Component type that reported it, such as `googlepay`.
  */
  readonly component: string;
  /**
  Adyen Web's error type, such as `ApiError`, or `sdkDownloadAborted` for a script.
  */
  readonly type: string;
  readonly code?: string;
  /**
  Adyen Web's message, or the address of the script, cut to 300 characters.
  */
  readonly message?: string;
}

/**
An Adyen Web error the page left uncaught or a call into the SDK threw.
*/
export interface ThrownError {
  /**
  Adyen Web's error name, such as `IMPLEMENTATION_ERROR`.
  */
  readonly name: string;
  /**
  The error's message, cut to 300 characters.
  */
  readonly message: string;
}

/**
Checkout analytics: what Adyen Web's own analytics request bodies reported,
read the same way whether the page or the Scan's network capture saw them.
*/
export interface CheckoutAnalytics {
  /**
  SDK fields of setup and event bodies; later bodies win per field.
  */
  readonly sdk: AnalyticsData;
  /**
  The latest `rendered` event per component type, oldest first.
  */
  readonly rendered: readonly RenderedComponent[];
  /**
  Component types any info event named.
  */
  readonly paymentMethods: readonly string[];
  /**
  Error events and abandoned script downloads, oldest first, each once; at most 20.
  */
  readonly errors?: readonly ReportedError[];
  /**
  Payment method types Drop-in last reported it did not render (`paymentListDisplayed`, since 6.42.0).
  */
  readonly unavailable?: readonly string[];
}

/**
The capture record: everything the config interceptor observed in one
frame, published on a page global for the page extractor.
*/
export interface CheckoutCapture {
  /**
  A device fingerprint iframe was observed, even if the SDK later removed it.
  */
  readonly deviceFingerprintObserved?: true;
  /**
  True when an observed checkout instance exposes the pre-v6 create API.
  */
  readonly legacyCheckoutApi?: true;
  /**
  Wallet components the merchant attempted to create through the exposed Adyen Web SDK.
  */
  readonly walletComponents?: readonly WalletMethod[];
  /**
  Adyen Web errors left uncaught in the frame or thrown by a call into the SDK, each once; at most 20.
  */
  readonly thrownErrors?: readonly ThrownError[];
  readonly captured: CapturedCheckoutOptions | null;
  /**
  Values inferred from partial signals, per signal; newer values win within a signal.
  */
  readonly inferred: Readonly<Partial<Record<InferenceSignal, CheckoutConfig>>>;
  /**
  Number of AdyenCheckout initialisations.
  */
  readonly initCount: number;
  /**
  What the page's Adyen checkout analytics requests reported.
  */
  readonly analytics: CheckoutAnalytics;
}

/**
Checkout configuration as observed, by source. Only configuration evidence
(shared/scan-evidence.ts) reads it; everything else asks that module.
*/
export interface ObservedCheckoutConfig {
  /**
  Options captured from AdyenCheckout and component calls; null when none were.
  */
  readonly captured: CapturedCheckoutOptions | null;
  /**
  Config found in mounted Adyen Preact trees (including bundled integrations).
  */
  readonly component: CheckoutConfig | null;
  /**
  Values inferred from partial signals: Adyen request URLs (such as environment,
  clientKey, and locale) and option-shaped JSON the page parsed, which any page
  data can carry.
  */
  readonly inferred: Readonly<Partial<Record<InferenceSignal, CheckoutConfig>>>;
}

export type WalletMethod = 'applepay' | 'googlepay';
/**
What the browser reported for the script a wallet loads: `blocked` by an enforced CSP, or
`failed` for any other load error.
*/
export type WalletScriptState = 'loaded' | 'blocked' | 'failed';

/**
A request to a wallet's host that an enforced Content Security Policy blocked.
*/
export interface WalletCspBlock {
  readonly method: WalletMethod;
  /**
  The directive that blocked it, such as `frame-src`.
  */
  readonly directive: string;
}

export interface WalletBrowserEvidence {
  readonly secureContext?: boolean;
  readonly paymentAllowed?: boolean;
  readonly googlePayScript?: WalletScriptState;
  readonly applePayScript?: WalletScriptState;
  /**
  Requests to Google Pay's or Apple Pay's host that an enforced CSP blocked, each once; at most 20.
  */
  readonly cspBlocks?: readonly WalletCspBlock[];
  /**
  Wallets whose button, or entry in Drop-in's list, is in the frame's DOM.
  */
  readonly shown?: readonly WalletMethod[];
}

/**
What a request for a file returned, made without credentials and without following a redirect.
*/
export type FileProbe =
  | { readonly status: 'redirected' | 'unavailable' | 'too-large' }
  | { readonly status: 'http'; readonly code: number }
  | { readonly status: 'read'; readonly bytes: Uint8Array; readonly contentType: string };

/**
Whose Apple Pay certificate validates the merchant: Adyen's, or the merchant's own.
*/
export type ApplePayCertificate = 'adyen' | 'own';

/**
The Scan's check of the Apple Pay domain association file on the hostname Apple Pay most likely
validates with. Which hostnames are registered is not visible to a browser.
*/
export interface ApplePayDomainEvidence {
  readonly hostname: string;
  /**
  The scan evidence the hostname was taken from, such as `the Apple Pay domainName option`.
  */
  readonly basis: string;
  /**
  The certificate whose file was checked: the merchant's own when Apple Pay sets
  `onValidateMerchant` or only that file is served, else Adyen's.
  */
  readonly certificate: ApplePayCertificate;
  /**
  `inconclusive` when the file or Adyen's reference could not be read.
  */
  readonly status: 'pass' | 'fail' | 'inconclusive';
  /**
  What Chrome found at the file's URL.
  */
  readonly message: string;
}

export interface WalletFrameEvidence extends WalletBrowserEvidence {
  readonly methods: readonly WalletMethod[];
  readonly hostname: string;
  readonly embedded: boolean;
}

/**
One frame's page extraction, produced by the page extractor in each accessible frame.
*/
export interface PageExtractResult {
  /**
  A device fingerprint iframe was observed during this document's lifetime.
  */
  readonly deviceFingerprintObserved?: true;
  /**
  True when the frame exposes the pre-v6 checkout API or mounted tree shape.
  */
  readonly legacyCheckoutApi?: true;
  readonly adyenMetadata: AdyenWebMetadata | null;
  readonly observedConfig: ObservedCheckoutConfig;
  /**
  Number of distinct AdyenCheckout instances whose options mounted Adyen trees
  exposed; components created from one checkout count once.
  */
  readonly componentMountCount?: number;
  /**
  What the frame's Adyen checkout analytics requests reported; absent when none reported anything.
  */
  readonly analytics?: CheckoutAnalytics;
  readonly walletBrowser?: WalletBrowserEvidence;
  readonly walletComponents?: readonly WalletMethod[];
  /**
  Adyen Web errors left uncaught in the frame or thrown by a call into the SDK.
  */
  readonly thrownErrors?: readonly ThrownError[];
  /**
  True when a `.adyen-checkout__dropin` element is present in the DOM.
  */
  readonly hasDropinDOM?: boolean;
  /**
  True when a `.adyen-checkout__card-input` Card component element is present.
  */
  readonly hasCardDOM?: boolean;
  /**
  True when a new-card (not stored-card) Card form is rendered.
  */
  readonly hasNewCardFormDOM?: boolean;
  /**
  True when every rendered new-card form in this frame belongs to Drop-in's Bancontact item.
  */
  readonly hasOnlyBancontactFormDOM?: true;
  /**
  True when the Card component renders its cardholder name field.
  */
  readonly hasCardHolderNameDOM?: boolean;
  readonly scripts: ScriptTag[];
  readonly links: LinkTag[];
  readonly iframes: IframeInfo[];
  /**
  Policies of the `<meta http-equiv="Content-Security-Policy">` tags in the document head, in order.
  */
  readonly metaCsp?: string[];
  /**
  Resource timing entries observed in the current document.
  */
  readonly observedRequests?: ObservedRequest[];
  /**
  Number of times AdyenCheckout has been initialised.
  */
  readonly checkoutInitCount?: number;
  /**
  True when an Adyen API key pattern was found in inline scripts or config.
  */
  readonly apiKeyDetected?: boolean;
  /**
  CSS styling info for Adyen components (class overrides vs custom properties).
  */
  readonly adyenStyles: AdyenStyleInfo;
  /**
  True when this frame is not the top-level document.
  */
  readonly isInsideIframe: boolean;
  /**
  Inside an iframe: true when the frame can read its parent's location, the
  test Adyen Web uses before `redirectFromTopWhenInIframe` redirects the top window.
  */
  readonly isParentSameOrigin?: boolean;
  readonly pageUrl: string;
  readonly pageProtocol: string;
}

/**
Fields of the Checkout page that the frame merge reads from more than the selected frame.
*/
type MergedFrameField =
  | 'adyenMetadata'
  | 'observedConfig'
  | 'analytics'
  | 'walletBrowser'
  | 'walletComponents'
  | 'thrownErrors'
  | 'hasDropinDOM'
  | 'hasCardDOM'
  | 'hasNewCardFormDOM'
  | 'hasCardHolderNameDOM'
  | 'apiKeyDetected'
  | 'isInsideIframe';

/**
The Checkout page: every accessible frame's page extraction merged into one
view. Fields come from the selected frame, the frame with the strongest
checkout signals, unless their comment names a wider scope.
*/
export interface CheckoutPage extends Omit<PageExtractResult, MergedFrameField> {
  /**
  Selected frame, else the first frame that exposed SDK metadata.
  */
  readonly adyenMetadata: AdyenWebMetadata | null;
  /**
  All frames, the selected frame first, earlier frames winning per field; captured options are
  complete only when the first frame that shows configuration captured them whole.
  */
  readonly observedConfig: ObservedCheckoutConfig;
  /**
  All frames; earlier frames win per SDK field and rendered component type, and payment methods
  are combined. The page's evidence only: checks read the Scan's reading, `ScanPayload.analytics`.
  */
  readonly analytics?: CheckoutAnalytics;
  /**
  Browser observations from the same frames where a wallet component was observed.
  */
  readonly walletFrames?: readonly WalletFrameEvidence[];
  /**
  All frames: Adyen Web errors left uncaught or thrown by a call into the SDK, each once.
  */
  readonly thrownErrors?: readonly ThrownError[];
  /**
  Selected frame or any merchant frame: a `.adyen-checkout__dropin` element is present.
  */
  readonly hasDropinDOM?: boolean;
  /**
  Selected frame or any merchant frame: a `.adyen-checkout__card-input` Card element is present.
  */
  readonly hasCardDOM?: boolean;
  /**
  Selected frame or any merchant frame: a new-card (not stored-card) Card form is rendered.
  */
  readonly hasNewCardFormDOM?: boolean;
  /**
  Selected frame or any merchant frame: the Card component renders its cardholder name field.
  */
  readonly hasCardHolderNameDOM?: boolean;
  /**
  All frames: an Adyen API key pattern was found in inline scripts or config.
  */
  readonly apiKeyDetected?: boolean;
  /**
  Merchant frames: checkout runs inside a merchant iframe rather than the top-level document.
  */
  readonly checkoutInIframe: boolean;
}

// ─── Checkout Config (detected from page) ────────────────────────────────────

/**
Where a callback was registered:
- `'checkout'` — on the AdyenCheckout instance (recommended).
- `'component'` — on a component such as Card or Dropin.
*/
export type CallbackSource = 'checkout' | 'component';

/**
Configuration evidence for conditional fields in Advanced-flow state.data.
*/
export interface StateDataOptions {
  readonly billingAddressRequired?: boolean;
  readonly shippingAddressRequired?: boolean;
  readonly personalDetailsRequired?: boolean;
  readonly showEmailAddress?: boolean;
  readonly enableStoreDetails?: boolean;
  readonly storePaymentMethod?: boolean;
  readonly socialSecurityNumber?: boolean;
  readonly installments?: boolean;
  readonly bankAccount?: boolean;
  readonly company?: boolean;
  readonly personalDetails?: boolean;
  readonly invoiceBillingAddress?: boolean;
  readonly invoiceDeliveryAddress?: boolean;
}

export interface CheckoutConfig {
  /**
  Locale keys in merchant translations, without retaining translation content.
  */
  readonly customTranslationLocales?: readonly string[];
  readonly clientKey?: string;
  readonly environment?: string;
  readonly locale?: string;
  readonly countryCode?: string;
  readonly riskEnabled?: boolean;
  /**
  Derived from checkout config analytics.enabled when present.
  */
  readonly analyticsEnabled?: boolean;
  /**
  Explicit Card hasHolderName, directly or in Drop-in paymentMethodsConfiguration.card.
  */
  readonly hasHolderName?: boolean;
  readonly onSubmit?: CallbackSource;
  readonly onAdditionalDetails?: CallbackSource;
  readonly onPaymentCompleted?: CallbackSource;
  readonly onPaymentFailed?: CallbackSource;
  readonly onError?: CallbackSource;
  readonly beforeSubmit?: CallbackSource;
  /**
  Every distinct captured onSubmit function source, AdyenCheckout's first, each cut to 1,200 characters.
  */
  readonly onSubmitSources?: readonly string[];
  /**
  Every distinct captured beforeSubmit function source, AdyenCheckout's first, each cut to 1,200 characters.
  */
  readonly beforeSubmitSources?: readonly string[];
  /**
  True when a session object was detected in the checkout configuration (Sessions flow indicator).
  */
  readonly hasSession?: boolean;
  /**
  When true, Adyen Web performs redirects in the top-level window when checkout runs in an iframe.
  */
  readonly redirectFromTopWhenInIframe?: boolean;
  /**
  AdyenCheckout-level showPayButton, which every component inherits unless it sets its own.
  */
  readonly showPayButton?: boolean;
  /**
  Payment method types whose `paymentMethodsConfiguration` entry sets `showPayButton: false`.
  */
  readonly hiddenPayButtonMethods?: readonly string[];
  /**
  Payment method types in the `paymentMethodsResponse` passed to AdyenCheckout.
  */
  readonly offeredPaymentMethods?: readonly string[];
  readonly stateDataOptions?: StateDataOptions;
  readonly stateDataOptionsByMethod?: Readonly<Record<string, StateDataOptions>>;
  readonly hasPaymentOrder?: true;
  /**
  Apple Pay's `domainName` option, which Adyen Web sends instead of the frame's hostname when it requests the Apple Pay session.
  */
  readonly applePayDomainName?: string;
  /**
  True when Apple Pay sets `onValidateMerchant`, so the merchant's server requests the Apple Pay session with its own certificate.
  */
  readonly applePayValidatesMerchant?: true;
  // ─── v6 Deprecated Properties ───────────────────────────────────────────────
  /**
  Deprecated in v6: use disableFinalAnimation instead.
  */
  readonly setStatusAutomatically?: boolean;
  /**
  Deprecated in v6: must be set in Card config, not globally. Presence-only flag.
  */
  readonly installmentOptions?: true;
  /**
  Ignored in v6 when set on AdyenCheckout: only Drop-in reads paymentMethodsConfiguration. Presence-only flag.
  */
  readonly paymentMethodsConfigurationOnCheckout?: true;
  /**
  Deprecated in v6: no longer used.
  */
  readonly showBrandsUnderCardNumber?: boolean;
  /**
  Deprecated in v6: no longer used.
  */
  readonly showFormInstruction?: boolean;
  /**
  Deprecated in v6: removed, should be deleted from config.
  */
  readonly onValid?: CallbackSource;
  /**
  Deprecated in v6: renamed to onOrderUpdated.
  */
  readonly onOrderCreated?: CallbackSource;
  /**
  Deprecated in v6 (PayPal): use onShippingAddressChange + onShippingOptionsChange.
  */
  readonly onShippingChange?: CallbackSource;
  /**
  Deprecated in v6 (PayPal): renamed to onAuthorized.
  */
  readonly onShopperDetails?: CallbackSource;
}

// ─── Network Captures ─────────────────────────────────────────────────────────

export interface CapturedHeader {
  readonly name: string;
  readonly value: string;
}

export interface CapturedRequest {
  readonly url: string;
  readonly type: 'main_frame' | 'script' | 'stylesheet' | 'other';
  readonly responseHeaders: CapturedHeader[];
  readonly statusCode: number;
}

// ─── Scan Payload ─────────────────────────────────────────────────────────────

/**
The browser signal that established the running SDK version, strongest first.
*/
export type SdkVersionSource = 'metadata' | 'analytics' | 'script-url' | 'request-url' | 'bundle';

export interface VersionInfo {
  readonly detected: string | null;
  /**
  Signal that produced the detected version; absent when no version was detected.
  */
  readonly source?: SdkVersionSource;
  readonly latest: string | null;
  /**
  ISO timestamp when the detected version was published to npm, when known.
  */
  readonly detectedReleasedAt?: string;
}

/**
The checkout document's response headers. Unavailable means neither the
tab's response nor a separate request exposed them, so header checks cannot
tell a missing header from an unseen one.
*/
export type DocumentHeaders =
  | { readonly status: 'unavailable' }
  | {
      readonly status: 'observed';
      /**
      URL of the document the headers belong to.
      */
      readonly url: string;
      /**
      `captured`: the tab's own response during the scan; `fetched`: a separate request for the URL.
      */
      readonly source: 'captured' | 'fetched';
      readonly headers: readonly CapturedHeader[];
    };

export interface ScanPayload {
  readonly tabId: number;
  readonly pageUrl: string;
  readonly page: CheckoutPage;
  readonly documentHeaders: DocumentHeaders;
  readonly capturedRequests: CapturedRequest[];
  readonly versionInfo: VersionInfo;
  /**
  Checkout analytics the page reported, then the bodies the Scan observed on the network; null
  when no body reported anything.
  */
  readonly analytics: CheckoutAnalytics | null;
  /**
  The Apple Pay domain association file check; absent when the Scan observed no Apple Pay or had
  no public hostname to check.
  */
  readonly applePayDomain?: ApplePayDomainEvidence;
  readonly scannedAt: string; // ISO 8601
}

// ─── Scan Result ─────────────────────────────────────────────────────────────

export interface HealthScore {
  readonly score: number; // 0-100
  readonly passing: number;
  readonly failing: number;
  readonly warnings: number;
  readonly total: number;
  /**
  Skipped checks the scan lacked the evidence to decide.
  */
  readonly unverified: number;
  /**
  `incomplete`: nothing failed or warned, but some checks could not be verified.
  */
  readonly tier: 'excellent' | 'incomplete' | 'issues' | 'critical';
}

/**
The Standard Drop-in frontend assessment. `not-applicable`: the integration
is known to use another flow or flavor; `unknown`: a criterion could not be
confirmed either way.
*/
export interface StandardCompliance {
  readonly status: 'met' | 'not-met' | 'not-applicable' | 'unknown';
  readonly reasons: readonly string[];
}

/**
Whether Adyen Web is loaded on the page; distinct from checkout activity.
*/
export interface SdkPresence {
  readonly detected: boolean;
  readonly source: 'metadata' | 'adyen-script' | 'checkout-config' | 'analytics' | 'none';
}

/**
Whether reliable SDK evidence permits inspection under the v6+ support policy.
Bundle-text versions are hints only and cannot establish support.
*/
export type SdkSupport =
  | { readonly status: 'supported'; readonly version: string }
  | { readonly status: 'unsupported'; readonly version: string | null }
  | { readonly status: 'unknown' };

// ─── Implementation Attributes ───────────────────────────────────────────────

export type AdyenEnvironment = 'test' | 'live' | 'live-in';
export type AdyenRegion = 'APSE' | 'AU' | 'IN' | 'EU' | 'NEA' | 'US' | 'unknown';
export type IntegrationFlavor = 'Drop-in' | 'Components' | 'Custom' | 'Unknown';
export type IntegrationFlow = 'sessions' | 'advanced' | 'unknown';
type ImportMethod = 'CDN' | 'Adyen' | 'Unknown';

/**
Signals that establish the integration flow.
*/
interface IntegrationFlowSignals {
  readonly hasSessionsRequest: boolean;
  readonly hasSessionConfig: boolean;
  readonly hasAnalyticsSessionId: boolean;
  readonly hasCheckoutConfig: boolean;
  readonly hasAnalyticsData: boolean;
  /**
  A captured onSubmit, which Adyen Web calls instead of the session's /payments request.
  */
  readonly hasOnSubmit: boolean;
}

/**
What the Scan concluded about how the integration is built, each with the
signal it came from. Derived once per scan payload; checks, the Standard
Drop-in frontend assessment, views, and reports all read the same record.
*/
export interface ImplementationAttributes {
  readonly flavor: {
    readonly value: IntegrationFlavor;
    readonly source:
      | 'analytics'
      | 'dropin-pattern'
      | 'dropin-dom'
      | 'checkout-config'
      | 'sdk-loaded-no-checkout'
      | 'unknown';
  };
  readonly flow: { readonly value: IntegrationFlow; readonly signals: IntegrationFlowSignals };
  readonly environment: {
    /**
    Strongest environment: checkout configuration, then client key prefix, then API and analytics traffic.
    */
    readonly value: AdyenEnvironment | null;
    readonly source: 'config' | 'client-key' | 'network' | 'unknown';
    /**
    Environment of Adyen CDN asset hosts, independent of configuration.
    */
    readonly cdn: AdyenEnvironment | null;
    /**
    Environment of the strongest observed client key's prefix.
    */
    readonly clientKey: AdyenEnvironment | null;
    /**
    Environment of Adyen API and analytics hosts.
    */
    readonly network: AdyenEnvironment | null;
  };
  readonly region: {
    /**
    Configured region, else the region of Adyen API and analytics hosts.
    */
    readonly value: AdyenRegion;
    readonly source: 'config' | 'network' | 'unknown';
    /**
    Region the live Adyen CDN asset hosts serve: the region they name, else EU.
    */
    readonly cdn: AdyenRegion;
  };
  /**
  Visible Adyen-hosted script origin; other import methods stay unknown.
  */
  readonly importMethod: ImportMethod;
  /**
  Observable signs of an active checkout, distinct from SDK presence.
  */
  readonly checkoutActivity: boolean;
}

export interface ScanResult {
  readonly tabId: number;
  readonly pageUrl: string;
  readonly scannedAt: string;
  readonly sdkPresence: SdkPresence;
  readonly sdkSupport: SdkSupport;
  readonly attributes: ImplementationAttributes;
  readonly checks: CheckResult[];
  readonly health: HealthScore;
  readonly standardCompliance: StandardCompliance;
  readonly payload: ScanPayload;
}
