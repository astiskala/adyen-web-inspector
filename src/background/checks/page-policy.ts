/**
Page policy — the checkout document's response headers as checks read them:
the evidence for each header, and the Content-Security-Policy it enforces,
from its headers and the meta tags of its head.
Headers can be unavailable, and then a missing header is unknown rather
than absent. Every enforced policy applies, so a resource is allowed only
when all of them allow it.
*/

import type { ScanPayload, ScriptTag } from '../../shared/types.js';
import {
  isUrlAllowedByCsp,
  getEffectiveCspSources,
  parseCsp,
  readScriptAllowance,
  type ScriptAllowance,
} from '../../shared/csp-utilities.js';

type CspDirective = Parameters<typeof getEffectiveCspSources>[1];
type GoverningSources = NonNullable<ReturnType<typeof getEffectiveCspSources>>;
type ParsedCsp = ReturnType<typeof parseCsp>;

/**
Evidence for one response header of the checkout document.
*/
export type DocumentHeaderEvidence =
  | { readonly state: 'unavailable' }
  | { readonly state: 'absent' }
  | { readonly state: 'present'; readonly value: string };

interface EnforcedPagePolicy {
  readonly status: 'enforced';
  /**
  `header` when the response headers set a policy, else `meta`: only meta tags set one.
  */
  readonly delivery: 'header' | 'meta';
  /**
  Returns true when every enforced policy allows the URL for a directive other than script-src.
  */
  allows: (directive: Exclude<CspDirective, 'script-src'>, url: string) => boolean;
  /**
  Whether an external script loads under every enforced policy: blocked when
  any blocks it, else needing a trusted insertion when any requires one, else
  `unverified-nonce` when a policy allows it only by a nonce that could not be compared.
  */
  scriptAllowance: (script: ScriptTag) => PageScriptAllowance;
  /**
  Governing sources per policy, following fallbacks; null where a policy leaves it unrestricted.
  */
  governing: (directive: CspDirective) => readonly (GoverningSources | null)[];
  /**
  Returns the first governing source list that does not allow every HTTPS origin (`*`, `https:`, `https://*`, or their http forms).
  */
  restrictive: (directive: CspDirective) => GoverningSources | undefined;
  /**
  Returns true when any enforced policy declares the directive by name.
  */
  declares: (directive: string) => boolean;
}

/**
How a policy treats a script. `unverified-nonce`: the headers came from a
separate request, whose per-response nonce differs from the one the page
loaded with, so a script carrying a nonce under a policy that lists nonce
sources is taken as allowed without comparing the nonce.
*/
export type PageScriptAllowance = ScriptAllowance | 'unverified-nonce';

/**
The checkout document's policy: headers unavailable, no enforcement (possibly report-only),
or enforced policies. Report-only policies never restrict resources.
*/
export type PagePolicy =
  | EnforcedPagePolicy
  | { readonly status: 'unavailable' }
  | { readonly status: 'absent'; readonly reportOnly?: true };

type ObservedHeaders = Extract<ScanPayload['documentHeaders'], { status: 'observed' }>;

/**
Every value of a header, case-insensitively.
*/
function headerValues(headers: ObservedHeaders, name: string): string[] {
  const lower = name.toLowerCase();
  return headers.headers
    .filter((header) => header.name.toLowerCase() === lower)
    .map((header) => header.value);
}

/**
Reads one response header of the checkout document. Repeated values are
joined with `, `, as Fetch combines them, so a header reads the same
whether it came from the tab's own response or a separate request.
*/
export function readDocumentHeader(payload: ScanPayload, name: string): DocumentHeaderEvidence {
  const { documentHeaders } = payload;
  if (documentHeaders.status === 'unavailable') return { state: 'unavailable' };
  const values = headerValues(documentHeaders, name);
  return values.length === 0 ? { state: 'absent' } : { state: 'present', value: values.join(', ') };
}

/**
Sources that allow every HTTPS origin: http sources also match their secure upgrade.
*/
const ANY_HTTPS_SOURCES: ReadonlySet<string> = new Set([
  '*',
  ...['https', 'http'].flatMap((scheme) => [`${scheme}:`, `${scheme}://*`]),
]);

function isAnySourceAllowed(governing: GoverningSources): boolean {
  return governing.sources.some((source) => ANY_HTTPS_SOURCES.has(source.toLowerCase()));
}

const ALLOWANCE_PRECEDENCE: readonly PageScriptAllowance[] = [
  'blocked',
  'needs-trusted-insertion',
  'unverified-nonce',
];

function combineScriptAllowances(allowances: readonly PageScriptAllowance[]): PageScriptAllowance {
  return ALLOWANCE_PRECEDENCE.find((allowance) => allowances.includes(allowance)) ?? 'allowed';
}

function hasNonceSource(policy: ParsedCsp): boolean {
  return (
    getEffectiveCspSources(policy, 'script-src')?.sources.some((source) =>
      source.toLowerCase().startsWith("'nonce-")
    ) === true
  );
}

const META_IGNORED_DIRECTIVES: ReadonlySet<string> = new Set([
  'frame-ancestors',
  'report-uri',
  'report-to',
  'sandbox',
]);

/**
Browsers ignore some directives in a meta tag policy.
*/
function parseMetaCsp(content: string): ParsedCsp {
  const { directives } = parseCsp(content);
  return {
    directives: Object.fromEntries(
      Object.entries(directives).filter(([name]) => !META_IGNORED_DIRECTIVES.has(name))
    ),
  };
}

/**
One enforced policy, and whether a script's nonce can be compared with it:
a meta tag policy is read from the page as loaded, and so is the tab's own
response, but a separate request receives another nonce.
*/
interface EnforcedCsp {
  readonly csp: ParsedCsp;
  readonly isNonceComparable: boolean;
}

/**
Reads the enforced Content-Security-Policy of the checkout document: its
response headers, and the meta tags of its head. A policy is unavailable
when the headers are, since a header policy could restrict further.
*/
export function readPagePolicy(payload: ScanPayload): PagePolicy {
  const { documentHeaders } = payload;
  if (documentHeaders.status === 'unavailable') return { status: 'unavailable' };
  const isHeaderNonceComparable = documentHeaders.source === 'captured';

  const headerPolicies = headerValues(documentHeaders, 'content-security-policy')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value !== '')
    .map((value) => ({ csp: parseCsp(value), isNonceComparable: isHeaderNonceComparable }));
  const metaPolicies = (payload.page.metaCsp ?? [])
    .map(parseMetaCsp)
    .filter((csp) => Object.keys(csp.directives).length > 0)
    .map((csp) => ({ csp, isNonceComparable: true }));
  const enforced: readonly EnforcedCsp[] = [...headerPolicies, ...metaPolicies];
  if (enforced.length === 0) {
    const hasReportOnly = headerValues(documentHeaders, 'content-security-policy-report-only').some(
      (value) => value.trim() !== ''
    );
    return hasReportOnly ? { status: 'absent', reportOnly: true } : { status: 'absent' };
  }
  const policies = enforced.map(({ csp }) => csp);

  const governing = (directive: CspDirective): (GoverningSources | null)[] =>
    policies.map((policy) => getEffectiveCspSources(policy, directive));
  const scriptAllowanceUnder = (
    { csp, isNonceComparable }: EnforcedCsp,
    script: ScriptTag
  ): PageScriptAllowance => {
    const allowance = readScriptAllowance(csp, script.src, payload.pageUrl, script);
    return allowance !== 'allowed' &&
      !isNonceComparable &&
      script.nonce !== undefined &&
      hasNonceSource(csp)
      ? 'unverified-nonce'
      : allowance;
  };

  return {
    status: 'enforced',
    delivery: headerPolicies.length > 0 ? 'header' : 'meta',
    allows: (directive, url) =>
      policies.every((policy) => isUrlAllowedByCsp(policy, directive, url, payload.pageUrl)),
    scriptAllowance: (script) =>
      combineScriptAllowances(enforced.map((policy) => scriptAllowanceUnder(policy, script))),
    governing,
    restrictive: (directive) =>
      governing(directive).find(
        (sources): sources is GoverningSources => sources !== null && !isAnySourceAllowed(sources)
      ),
    declares: (directive) => policies.some((policy) => policy.directives[directive] !== undefined),
  };
}
