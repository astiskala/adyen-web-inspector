import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
Validate that all documentation links referenced in check source files are reachable.

These tests make live HTTP requests and are skipped by default.
Run with `RUN_LINK_CHECKS=1 pnpm test` to check external links.
*/

function collectDocumentationUrls(): Set<string> {
  const checksDirectory = resolve(__dirname, '../../../src/checks');
  const allUrls = new Set<string>();
  // Match URLs in docsUrl properties and string constant assignments.
  const urlPattern = /['"`](https?:\/\/[^'"`\s]+)['"`]/g;

  const files = readdirSync(checksDirectory, { recursive: true, encoding: 'utf8' });
  for (const file of files) {
    if (!file.endsWith('.ts')) continue;
    const content = readFileSync(resolve(checksDirectory, file), 'utf8');
    for (const match of content.matchAll(urlPattern)) {
      const url = match[1];
      if (url !== undefined && url !== '') {
        allUrls.add(url);
      }
    }
  }

  return allUrls;
}

const allowedDocumentHosts = [
  'docs.adyen.com',
  'owasp.org',
  'github.com',
  'developer.mozilla.org',
  'w3.org',
];

function isAllowedHost(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return allowedDocumentHosts.some(
      (allowedHost) => hostname === allowedHost || hostname.endsWith(`.${allowedHost}`)
    );
  } catch {
    // Ignore invalid URLs
    return false;
  }
}

const urlsToTest = [...collectDocumentationUrls()].filter((url) => isAllowedHost(url));

it('collects the documentation links of every rule', () => {
  expect(urlsToTest).toContain('https://docs.adyen.com/risk-management/');
});

describe.skipIf(process.env['RUN_LINK_CHECKS'] === undefined)('Link Validation', () => {
  describe('Referenced Documentation Links', () => {
    for (const url of urlsToTest) {
      it.concurrent(
        `should be reachable: ${url}`,
        async () => {
          const response = await fetch(url, { method: 'HEAD' });
          // Some sites might return 405 for HEAD, so we retry with GET if needed
          if (response.status === 405) {
            const retryResponse = await fetch(url);
            expect(retryResponse.status).toBeLessThan(400);
          } else {
            expect(response.status).toBeLessThan(400);
          }
        },
        10_000
      );
    }
  });
});
