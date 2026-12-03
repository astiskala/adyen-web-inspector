/**
What identifies an export: the scan time as every view prints it, the names
of exported files, and the browser label, read from the user agent client
hints and string.
*/

import type { ScanResult } from './types.js';

/**
Who produced an exported report: the extension version and the browser label.
*/
export interface ReportMetadata {
  readonly extensionVersion: string;
  readonly browser: string;
}

const TIME_TO_THE_SECOND = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
} as const;
const UTC_TIME = new Intl.DateTimeFormat('en-GB', { ...TIME_TO_THE_SECOND, timeZone: 'UTC' });

/**
A scan time that tells two scans apart: the date and time to the second where
the reader is, then the UTC time for readers elsewhere. `timeZone` defaults
to the reader's.
*/
export function formatScannedAt(scannedAt: string, timeZone?: string): string {
  const date = new Date(scannedAt);
  const local = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...TIME_TO_THE_SECOND,
    ...(timeZone !== undefined && { timeZone }),
  }).format(date);
  return `${local} (${UTC_TIME.format(date)} UTC)`;
}

type ScanIdentity = Pick<ScanResult, 'pageUrl' | 'scannedAt'>;

function scannedHost({ pageUrl }: ScanIdentity): string {
  return URL.parse(pageUrl)?.host ?? 'page';
}

/**
The name of an exported file, without its extension: the scanned host and
the UTC scan time, so exports identify and sort themselves and carry nothing
from the page's path or query.
*/
export function exportFileStem(scan: ScanIdentity): string {
  const host = scannedHost(scan).replaceAll(/[^a-z0-9.-]/gi, '-');
  const time = scan.scannedAt.replaceAll(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `adyen-inspector-${host}-${time}`;
}

/**
The report tab's title, which the browser also proposes as the PDF file name.
*/
export function reportTitle(scan: ScanIdentity): string {
  return `Adyen Web Inspector report — ${scannedHost(scan)} — ${scan.scannedAt.slice(0, 10)}`;
}

interface NavigatorBrand {
  readonly brand: string;
  readonly version: string;
}

interface NavigatorUserAgentDataLike {
  readonly brands?: readonly NavigatorBrand[];
  readonly platform?: string;
}

function getUserAgentData(): NavigatorUserAgentDataLike | null {
  const navigatorWithUserAgentData = globalThis.navigator as Navigator & {
    userAgentData?: NavigatorUserAgentDataLike;
  };
  return navigatorWithUserAgentData.userAgentData ?? null;
}

function detectBrowserFromBrands(brands: readonly NavigatorBrand[]): NavigatorBrand | null {
  const preferredBrandNames = [
    'Microsoft Edge',
    'Google Chrome',
    'Chromium',
    'Opera',
    'Safari',
    'Firefox',
  ];

  for (const preferredBrandName of preferredBrandNames) {
    const matchedBrand = brands.find((brand) => brand.brand === preferredBrandName);
    if (matchedBrand !== undefined) {
      return matchedBrand;
    }
  }

  return brands.find((brand) => !brand.brand.startsWith('Not')) ?? null;
}

function detectBrowserFromUserAgent(userAgent: string): NavigatorBrand {
  const browserPatterns = [
    { brand: 'Microsoft Edge', pattern: /Edg\/([0-9.]+)/ },
    { brand: 'Opera', pattern: /OPR\/([0-9.]+)/ },
    { brand: 'Google Chrome', pattern: /Chrome\/([0-9.]+)/ },
    { brand: 'Firefox', pattern: /Firefox\/([0-9.]+)/ },
  ];

  for (const browserPattern of browserPatterns) {
    const match = browserPattern.pattern.exec(userAgent);
    if (match?.[1] !== undefined) {
      return { brand: browserPattern.brand, version: match[1] };
    }
  }

  if (userAgent.includes('Safari/')) {
    const safariVersionMatch = /Version\/([0-9.]+)/.exec(userAgent);
    if (safariVersionMatch?.[1] !== undefined) {
      return { brand: 'Safari', version: safariVersionMatch[1] };
    }
  }

  return { brand: 'Unknown Browser', version: '' };
}

/**
User-agent tokens and their platforms, most specific first: iOS user agents also mention Mac OS, and Android ones Linux.
*/
const USER_AGENT_PLATFORMS = [
  ['iphone', 'iOS'],
  ['ipad', 'iPadOS'],
  ['android', 'Android'],
  ['windows', 'Windows'],
  ['macintosh', 'macOS'],
  ['linux', 'Linux'],
] as const;

function detectPlatformFromUserAgent(userAgent: string): string {
  const normalizedUserAgent = userAgent.toLowerCase();
  const match = USER_AGENT_PLATFORMS.find(([token]) => normalizedUserAgent.includes(token));
  return match?.[1] ?? 'Unknown platform';
}

/**
Describes the browser and platform exporting a report, such as `Google Chrome 135 on macOS`.
*/
export function describeBrowser(): string {
  const userAgent = globalThis.navigator.userAgent;
  const userAgentData = getUserAgentData();

  let platform = detectPlatformFromUserAgent(userAgent);
  if (userAgentData?.platform !== undefined && userAgentData.platform !== '') {
    platform = userAgentData.platform;
  }

  let browserInfo = detectBrowserFromUserAgent(userAgent);
  if (userAgentData?.brands !== undefined && userAgentData.brands.length > 0) {
    browserInfo = detectBrowserFromBrands(userAgentData.brands) ?? browserInfo;
  }

  const versionSuffix = browserInfo.version === '' ? '' : ` ${browserInfo.version}`;
  return `${browserInfo.brand}${versionSuffix} on ${platform}`;
}
