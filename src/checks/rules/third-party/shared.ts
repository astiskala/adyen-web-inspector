/**
How the third-party rules match page scripts against the known vendor URL patterns in
`shared/constants.ts`.
*/

import type { ScanPayload } from '../../../shared/types.js';
import { extractHostname } from '../../../shared/utilities.js';

export const PCI_SCRIPT_INTEGRITY_DOCS_URL =
  'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security#scripts-integrity';

type ThirdPartyPattern = Readonly<{ name: string; pattern: RegExp; path?: RegExp }>;

/**
Whether a script URL's host, and path where the vendor pattern names one, match the vendor.
*/
export function isScriptMatchingPattern(source: string, entry: ThirdPartyPattern): boolean {
  const hostname = extractHostname(source);
  return (
    hostname !== null &&
    entry.pattern.test(hostname) &&
    (entry.path === undefined || entry.path.test(new URL(source).pathname))
  );
}

/**
The names of the vendors whose pattern matches a script on the page.
*/
export function findThirdPartyScripts(
  payload: ScanPayload,
  patterns: readonly ThirdPartyPattern[]
): string[] {
  const sources = payload.page.scripts.map((script) => script.src);
  return patterns
    .filter((entry) => sources.some((source) => isScriptMatchingPattern(source, entry)))
    .map((entry) => entry.name);
}
