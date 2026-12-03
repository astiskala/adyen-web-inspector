import type { CheckId } from './types.js';

/**
Where the check catalog explains every rule, under a heading named by the rule's ID.
*/
export const CHECK_CATALOG_URL =
  'https://github.com/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md';

/**
Links a stable check ID to the Inspector's explanation, not the remediation guide.
*/
export function checkCatalogUrl(id: CheckId): string {
  return `${CHECK_CATALOG_URL}#${id}`;
}
