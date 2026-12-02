import type { CheckId } from './types.js';

const CATALOG_URL =
  'https://github.com/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md';

/**
Links a stable check ID to the Inspector's explanation, not the remediation guide.
*/
export function checkCatalogUrl(id: CheckId): string {
  return `${CATALOG_URL}#${id}`;
}
