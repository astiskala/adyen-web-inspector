import { runChecks } from '../../src/background/checks/index';
import { calculateHealthScore } from '../../src/shared/health';
import { readSdkSupport } from '../../src/shared/sdk-support';
import { computeStandardCompliance } from '../../src/shared/standard-compliance';
import type {
  ScanPayload,
  PageExtractResult,
  CapturedCheckoutOptions,
  DocumentHeaders,
  CheckoutConfig,
  ObservedCheckoutConfig,
  CheckoutPage,
  AdyenWebMetadata,
  AnalyticsData,
  CheckoutAnalytics,
  CapturedHeader,
  CapturedRequest,
  ScanResult,
} from '../../src/shared/types';

type VersionInfo = ScanPayload['versionInfo'];

/**
Checkout configuration by source; sources not overridden were not observed.
*/
function makeObservedConfig(
  overrides: Partial<ObservedCheckoutConfig> = {}
): ObservedCheckoutConfig {
  return { captured: null, component: null, inferred: {}, ...overrides };
}

const EMPTY_PAGE = {
  adyenMetadata: null,
  scripts: [],
  links: [],
  iframes: [],
  adyenStyles: { classOverrideCount: 0, classOverrideSelectors: [], customPropertyCount: 0 },
  pageUrl: 'https://example.com/checkout',
  pageProtocol: 'https:',
} as const satisfies Partial<CheckoutPage>;

/**
Page overrides; observed configuration names only the sources that were observed.
*/
type PageOverrides<P> = Partial<Omit<P, 'observedConfig'>> & {
  readonly observedConfig?: Partial<ObservedCheckoutConfig>;
};

/**
Default minimal Checkout page with all Adyen-related fields set as safe defaults.
*/
export function makeCheckoutPage({
  observedConfig,
  ...overrides
}: PageOverrides<CheckoutPage> = {}): CheckoutPage {
  return {
    ...EMPTY_PAGE,
    checkoutInIframe: false,
    ...overrides,
    observedConfig: makeObservedConfig(observedConfig),
  };
}

/**
Default minimal single-frame page extraction, as the page extractor produces it.
*/
export function makePageExtract({
  observedConfig,
  ...overrides
}: PageOverrides<PageExtractResult> = {}): PageExtractResult {
  return {
    ...EMPTY_PAGE,
    isInsideIframe: false,
    ...overrides,
    observedConfig: makeObservedConfig(observedConfig),
  };
}

/**
Creates default Adyen metadata with optional field overrides.
*/
export function makeAdyenMetadata(overrides: Partial<AdyenWebMetadata> = {}): AdyenWebMetadata {
  return {
    version: '6.31.0',
    bundleType: 'esm',
    variants: ['dropin'],
    ...overrides,
  };
}

type CheckoutConfigOverrides = {
  [K in keyof CheckoutConfig]?: CheckoutConfig[K] | undefined;
};

/**
Creates a checkout config fixture and drops any override keys set to `undefined`.
*/
export function makeCheckoutConfig(overrides: CheckoutConfigOverrides = {}): CheckoutConfig {
  const base: CheckoutConfig = {
    clientKey: 'test_ABCDEFGHIJK',
    environment: 'test',
    locale: 'en-US',
    countryCode: 'US',
  };

  const merged = { ...base, ...overrides };
  const withoutUndefined = Object.fromEntries(
    Object.entries(merged).filter((entry) => entry[1] !== undefined)
  );
  return withoutUndefined;
}

/**
Wraps options as captured from AdyenCheckout or component calls. Pass
`complete` when AdyenCheckout's options were captured whole, so options
missing from them count as absent.
*/
export function makeCapturedConfig(
  options: CheckoutConfig,
  isComplete = false
): CapturedCheckoutOptions {
  return { options, complete: isComplete };
}

/**
Creates captured AdyenCheckout options from checkout config overrides.
*/
export function makeCapturedCheckoutConfig(
  overrides: CheckoutConfigOverrides = {},
  isComplete = false
): CapturedCheckoutOptions {
  return makeCapturedConfig(makeCheckoutConfig(overrides), isComplete);
}

/**
Creates detected/latest version info for scan fixtures.
*/
export function makeVersionInfo(overrides: Partial<VersionInfo> = {}): VersionInfo {
  return {
    detected: '6.31.0',
    latest: '6.40.0',
    ...overrides,
  };
}

/**
Creates checkout analytics with sensible SDK field defaults and no component events.
*/
export function makeAnalytics(
  sdk: Partial<AnalyticsData> = {},
  events: Partial<Omit<CheckoutAnalytics, 'sdk'>> = {}
): CheckoutAnalytics {
  return {
    sdk: { flavor: 'dropin', version: '6.31.0', buildType: 'esm', locale: 'en-US', ...sdk },
    rendered: [],
    paymentMethods: [],
    ...events,
  };
}

/**
Checkout document headers the scan could not observe.
*/
export const UNAVAILABLE_DOCUMENT_HEADERS: DocumentHeaders = { status: 'unavailable' };

/**
Checkout document headers captured from the tab's own response.
*/
export function makeDocumentHeaders(
  headers: readonly CapturedHeader[] = [],
  url = 'https://example.com/checkout'
): DocumentHeaders {
  return { status: 'observed', url, source: 'captured', headers };
}

/**
Creates a complete scan payload fixture with optional overrides.
*/
export function makeScanPayload(overrides: Partial<ScanPayload> = {}): ScanPayload {
  return {
    tabId: 1,
    pageUrl: 'https://example.com/checkout',
    page: makeCheckoutPage(),
    documentHeaders: makeDocumentHeaders(),
    capturedRequests: [],
    versionInfo: makeVersionInfo(),
    analytics: null,
    scannedAt: '2026-09-28T00:00:00.000Z',
    ...overrides,
  };
}

/**
Creates a stored scan result fixture whose conclusions, health score, and
Standard assessment follow from its payload and checks, as a scan's would.
The default payload exposes SDK metadata; the default checks are none.
*/
export function makeScanResult(overrides: Partial<ScanResult> = {}): ScanResult {
  const payload =
    overrides.payload ??
    makeScanPayload({ page: makeCheckoutPage({ adyenMetadata: makeAdyenMetadata() }) });
  const { conclusions } = runChecks(payload, []);
  const checks = overrides.checks ?? [];
  return {
    tabId: payload.tabId,
    pageUrl: payload.pageUrl,
    scannedAt: payload.scannedAt,
    ...conclusions,
    sdkSupport: readSdkSupport(payload.versionInfo, payload.page),
    checks,
    health: calculateHealthScore(checks),
    standardCompliance: computeStandardCompliance(
      payload.versionInfo.detected,
      conclusions.attributes
    ),
    ...overrides,
    payload,
  };
}

/**
Convenience factory for a payload with Adyen metadata and checkout config prefilled.
*/
export function makeAdyenPayload(
  metaOverrides: Partial<AdyenWebMetadata> = {},
  configOverrides: CheckoutConfigOverrides = {},
  payloadOverrides: Partial<ScanPayload> = {}
): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      adyenMetadata: makeAdyenMetadata(metaOverrides),
      observedConfig: { captured: makeCapturedCheckoutConfig(configOverrides, true) },
    }),
    ...payloadOverrides,
  });
}

/**
Creates a captured response header fixture.
*/
export function makeHeader(name: string, value: string): CapturedHeader {
  return { name, value };
}

/**
Creates a captured request fixture with overridable fields.
*/
export function makeRequest(
  url: string,
  overrides: Partial<CapturedRequest> = {}
): CapturedRequest {
  return {
    url,
    type: 'script',
    statusCode: 200,
    responseHeaders: [],
    ...overrides,
  };
}
