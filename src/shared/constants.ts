/**
Shared constants used across all extension components.
*/

import type { ShadowRootRecord } from './shadow-root-record.js';
import type {
  CheckoutCapture,
  WalletScriptState,
  HealthScore,
  IntegrationFlow,
  WalletCspBlock,
} from './types.js';

// ─── Client Key Prefixes ──────────────────────────────────────────────────────

export const CLIENT_KEY_TEST_PREFIX = 'test_';
export const CLIENT_KEY_LIVE_PREFIX = 'live_';
/**
Legacy origin key prefix — should be migrated to client key.
*/
export const ORIGIN_KEY_PREFIX = 'pub.v2.';

// ─── Adyen Translation Locales ───────────────────────────────────────────────

/**
Locales available in Adyen Web translations.
@see https://github.com/Adyen/adyen-web/tree/522975889a4287fe9c81cc138fcf3457e6bd5a6e/packages/server/translations
*/
export const ADYEN_WEB_TRANSLATION_LOCALES = [
  'ar',
  'bg-BG',
  'ca-ES',
  'cs-CZ',
  'da-DK',
  'de-DE',
  'el-GR',
  'en-US',
  'es-ES',
  'et-EE',
  'fi-FI',
  'fr-FR',
  'hr-HR',
  'hu-HU',
  'is-IS',
  'it-IT',
  'ja-JP',
  'ko-KR',
  'lt-LT',
  'lv-LV',
  'nl-NL',
  'no-NO',
  'pl-PL',
  'pt-BR',
  'pt-PT',
  'ro-RO',
  'ru-RU',
  'sk-SK',
  'sl-SI',
  'sv-SE',
  'zh-CN',
  'zh-TW',
] as const;

// ─── Third-party Script Patterns ──────────────────────────────────────────────

export const SESSION_REPLAY_PATTERNS = [
  { name: 'Hotjar', pattern: /(?:^|\.)hotjar\.com$/ },
  { name: 'FullStory', pattern: /(?:^|\.)fullstory\.com$/ },
  { name: 'Microsoft Clarity', pattern: /(?:^|\.)clarity\.ms$/ },
  { name: 'Mouseflow', pattern: /(?:^|\.)mouseflow\.com$/ },
  {
    name: 'LogRocket',
    pattern: /(?:^|\.)logrocket\.com$|^cdn\.(?:(?:logr-in|lr-in)\.com|lr-ingest\.io)$/,
  },
  { name: 'Inspectlet', pattern: /(?:^|\.)inspectlet\.com$/ },
  { name: 'Smartlook', pattern: /(?:^|\.)smartlook\.com$/ },
  { name: 'Contentsquare', pattern: /^t\.contentsquare\.net$/ },
] as const;

export const TAG_MANAGER_PATTERNS = [
  { name: 'Google Tag Manager', pattern: /(?:^|\.)googletagmanager\.com$/, path: /^\/gtm\.js$/ },
  { name: 'Google tag / GA4', pattern: /(?:^|\.)googletagmanager\.com$/, path: /^\/gtag\/js$/ },
  { name: 'Tealium', pattern: /(?:^|\.)tealiumiq\.com$/ },
  { name: 'Adobe Launch', pattern: /^assets\.adobedtm\.com$/ },
  { name: 'Segment', pattern: /(?:^|\.)(?:segment\.com|segment\.io)$/ },
] as const;

export const ANALYTICS_PATTERNS = [
  { name: 'Google Analytics', pattern: /(?:^|\.)google-analytics\.com$/ },
] as const;

export const AD_PIXEL_PATTERNS = [
  { name: 'Meta Pixel', pattern: /^connect\.facebook\.net$/ },
  { name: 'TikTok Pixel', pattern: /^analytics\.tiktok\.com$/ },
  { name: 'LinkedIn Insight', pattern: /^snap\.licdn\.com$/ },
  { name: 'Twitter/X Pixel', pattern: /^static\.ads-twitter\.com$/ },
  { name: 'Google Ads', pattern: /(?:^|\.)googleadservices\.com$/ },
  { name: 'Microsoft/Bing UET', pattern: /^bat\.bing\.com$/ },
  { name: 'Pinterest', pattern: /^s\.pinimg\.com$/, path: /^\/ct(?:\/|$)/ },
  { name: 'Snap', pattern: /(?:^|\.)sc-static\.net$/ },
] as const;

// ─── Risk Module ──────────────────────────────────────────────────────────────

export const DF_IFRAME_NAME = 'dfIframe';
export const DF_IFRAME_URL_PATTERN = /dfp\.[^/]+\.html/;

// ─── NPM Registry ─────────────────────────────────────────────────────────────

export const NPM_REGISTRY_URL = 'https://registry.npmjs.org/@adyen/adyen-web';
export const NPM_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ─── Storage Keys ─────────────────────────────────────────────────────────────

export const STORAGE_SCAN_RESULT_PREFIX = 'scan_result_';
export const STORAGE_NPM_CACHE_KEY = 'npm_cache_adyen_web';
export const STORAGE_CHECKOUT_ACTIVITY_PREFIX = 'checkout_activity_';
export const STORAGE_VERSION_PREFIX = 'adyen_version_';

// ─── Page Globals ─────────────────────────────────────────────────────────────

/**
Page globals the MAIN-world config interceptor publishes its capture record
on, the page extractor reads, and the Chrome adapter collects the
extraction from.
*/
export const PAGE_GLOBALS = {
  checkoutCapture: '__adyenWebInspectorCheckoutCapture',
  interceptorInstalled: '__adyenWebInspectorCapturedConfig__installed',
  pageExtractResultJson: '__adyenWebInspectorPageExtractResultJson',
  shadowRoots: '__adyenWebInspectorShadowRoots',
  observedResources: '__adyenWebInspectorObservedResources',
  googlePayScript: '__adyenWebInspectorGooglePayScript',
  applePayScript: '__adyenWebInspectorApplePayScript',
  walletCspBlocks: '__adyenWebInspectorWalletCspBlocks',
} as const;

/**
The page-global contract: what each page global holds. The config
interceptor writes the capture record, the page extractor reads it and
writes its serialized result. Page scripts can overwrite any of them, so
readers still check their shape.
*/
export interface PageGlobalValues {
  /**
  The config interceptor's capture record for this frame.
  */
  [PAGE_GLOBALS.checkoutCapture]?: CheckoutCapture;
  [PAGE_GLOBALS.interceptorInstalled]?: boolean;
  /**
  The page extractor's serialized `PageExtractResult` for this frame.
  */
  [PAGE_GLOBALS.pageExtractResultJson]?: string;
  /**
  The closed shadow roots the config interceptor recorded, so the page extractor can read checkout mounted inside them.
  */
  [PAGE_GLOBALS.shadowRoots]?: ShadowRootRecord;
  /**
  Checkout-related Resource Timing entries recorded from the start of the page, past the browser's buffer limit.
  */
  [PAGE_GLOBALS.observedResources]?: PerformanceEntry[];
  [PAGE_GLOBALS.googlePayScript]?: WalletScriptState;
  [PAGE_GLOBALS.applePayScript]?: WalletScriptState;
  /**
  Requests to a wallet's host that an enforced Content Security Policy blocked.
  */
  [PAGE_GLOBALS.walletCspBlocks]?: WalletCspBlock[];
}

// ─── Version Gates ────────────────────────────────────────────────────────────

/**
Minimum major version required for full inspection. Versions below this are blocked.
*/
export const MIN_SUPPORTED_MAJOR_VERSION = 6;
/**
Oldest Adyen Web version the inspector supports.
*/
export const MIN_SUPPORTED_VERSION = `${MIN_SUPPORTED_MAJOR_VERSION}.0.0`;

// ─── UI Constants ─────────────────────────────────────────────────────────────

/**
Status colours for the Chrome toolbar badge.
*/
export const STATUS_COLORS = {
  pass: '#188038',
  warn: '#b06000',
  fail: '#d93025',
  neutral: '#5f6368',
} as const;

/**
Colour of each health tier on the Chrome toolbar badge.
*/
export const HEALTH_TIER_COLORS: Readonly<Record<HealthScore['tier'], string>> = {
  excellent: STATUS_COLORS.pass,
  incomplete: STATUS_COLORS.neutral,
  issues: STATUS_COLORS.warn,
  critical: STATUS_COLORS.fail,
};

/**
Display labels for health tiers, shared by every view.
*/
export const HEALTH_TIER_LABELS: Readonly<Record<HealthScore['tier'], string>> = {
  excellent: 'Healthy',
  incomplete: 'Incomplete',
  issues: 'Needs attention',
  critical: 'Critical',
};

/**
Display labels for integration flows, shared by every view.
*/
export const INTEGRATION_FLOW_LABELS: Readonly<Record<IntegrationFlow, string>> = {
  sessions: 'Sessions',
  advanced: 'Advanced',
  unknown: 'Unknown',
};

export const DEVTOOLS_PANEL_TITLE = 'Adyen Inspector';
export const DEVTOOLS_PANEL_ICON_PATH = 'assets/icon-16.png';
export const DEVTOOLS_PANEL_PAGE = 'devtools/panel/panel.html';
