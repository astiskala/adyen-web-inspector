/**
Export redaction — what a scan result looks like once it leaves the browser.
Reports and JSON exports are shared with people who should not receive
shopper identifiers, redirect tokens, or merchant code, so by default URL
query values and fragments are masked (their keys stay), client keys and
analytics session IDs are masked wherever they appear, and captured callback
source is left out. The walk covers every string of the result, so a new
field cannot leak by being forgotten here. Only a check result's documentation
link is kept as it is: its rule writes it, and its query and fragment select
the guide for the integration.
*/

import type { ScanResult } from './types.js';

const MASK = '…';
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/g;
const TRAILING_PUNCTUATION: ReadonlySet<string> = new Set(['.', ',', ';', ':', ')']);
/**
Keys whose values are merchant callback source.
*/
const OMITTED_KEYS: ReadonlySet<string> = new Set(['onSubmitSources', 'beforeSubmitSources']);
/**
Keys whose string values identify the merchant account or a shopper session.
*/
const MASKED_KEYS: ReadonlySet<string> = new Set(['clientKey', 'sessionId']);
/**
Shorter values are too common in ordinary text to mask wherever they appear.
*/
const MINIMUM_SECRET_LENGTH = 8;
const VISIBLE_SUFFIX = 4;
const MINIMUM_HIDDEN = 12;

/**
Keeps a key's environment prefix, and its last characters when enough stay hidden.
*/
function maskKey(key: string): string {
  const prefix = key.slice(0, key.indexOf('_') + 1);
  const isLong = key.length - prefix.length >= MINIMUM_HIDDEN;
  return `${prefix}${MASK}${isLong ? key.slice(-VISIBLE_SUFFIX) : ''}`;
}

/**
Sentence punctuation after a URL in running text is not part of the URL.
*/
function urlLength(match: string): number {
  let end = match.length;
  while (TRAILING_PUNCTUATION.has(match.charAt(end - 1))) end -= 1;
  return end;
}

function redactUrl(match: string): string {
  const end = urlLength(match);
  const url = URL.parse(match.slice(0, end));
  if (url === null) return match;
  const query = [...new Set(url.searchParams.keys())].map((key) => `${key}=${MASK}`).join('&');
  return [
    url.origin,
    url.pathname,
    query === '' ? '' : `?${query}`,
    url.hash === '' ? '' : `#${MASK}`,
    match.slice(end),
  ].join('');
}

function redactText(text: string, secrets: readonly string[]): string {
  let redacted = text.replaceAll(URL_PATTERN, (match) => redactUrl(match));
  for (const secret of secrets) redacted = redacted.replaceAll(secret, () => maskKey(secret));
  return redacted;
}

/**
A value under a masked key is a secret unless it is too short to be one, such
as the environment a client key belongs to.
*/
function isSecret(key: string, entry: unknown): entry is string {
  return typeof entry === 'string' && MASKED_KEYS.has(key) && entry.length >= MINIMUM_SECRET_LENGTH;
}

function collectSecrets(value: unknown, secrets: Set<string>): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [key, entry] of Object.entries(value)) {
    if (isSecret(key, entry)) {
      secrets.add(entry);
    } else {
      collectSecrets(entry, secrets);
    }
  }
}

function redactValue(value: unknown, secrets: readonly string[]): unknown {
  if (typeof value === 'string') return redactText(value, secrets);
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry, secrets));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !OMITTED_KEYS.has(key))
      .map(([key, entry]) => [
        key,
        isSecret(key, entry) ? maskKey(entry) : redactValue(entry, secrets),
      ])
  );
}

/**
Returns the scan result as exports show it by default: the same findings,
without the values that identify a shopper, a session, or the merchant's code.
*/
export function redactScanResult(result: ScanResult): ScanResult {
  const secrets = new Set<string>();
  collectSecrets(result, secrets);
  // Longest first, so a secret that contains another is masked whole.
  const ordered = [...secrets].toSorted((a, b) => b.length - a.length);
  const redacted = redactValue(result, ordered) as ScanResult;
  return {
    ...redacted,
    checks: redacted.checks.map((check, index) => {
      const documentation = result.checks[index]?.docsUrl;
      return documentation === undefined ? check : { ...check, docsUrl: documentation };
    }),
  };
}
