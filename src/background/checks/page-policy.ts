/**
Page policy — the checkout document's response headers as checks read them:
the evidence for each header, and the Content-Security-Policy it enforces.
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
  Returns the first governing source list that allows neither `*` nor `https:`.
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
The checkout document's policy: headers unavailable, no policy, or enforced policies.
*/
export type PagePolicy =
  EnforcedPagePolicy | { readonly status: 'unavailable' } | { readonly status: 'absent' };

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
Reads one response header of the checkout document; the first value wins when repeated.
*/
export function readDocumentHeader(payload: ScanPayload, name: string): DocumentHeaderEvidence {
  const { documentHeaders } = payload;
  if (documentHeaders.status === 'unavailable') return { state: 'unavailable' };
  const [value] = headerValues(documentHeaders, name);
  return value === undefined ? { state: 'absent' } : { state: 'present', value };
}

function isAnySourceAllowed(governing: GoverningSources): boolean {
  return governing.sources.includes('*') || governing.sources.includes('https:');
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

/**
Reads the enforced Content-Security-Policy from the checkout document headers.
*/
export function readPagePolicy(payload: ScanPayload): PagePolicy {
  const { documentHeaders } = payload;
  if (documentHeaders.status === 'unavailable') return { status: 'unavailable' };
  const values = headerValues(documentHeaders, 'content-security-policy');

  const policies = values
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value !== '')
    .map(parseCsp);
  if (policies.length === 0) return { status: 'absent' };

  const governing = (directive: CspDirective): (GoverningSources | null)[] =>
    policies.map((policy) => getEffectiveCspSources(policy, directive));
  const isNonceComparable = documentHeaders.source === 'captured';
  const scriptAllowanceUnder = (policy: ParsedCsp, script: ScriptTag): PageScriptAllowance => {
    const allowance = readScriptAllowance(policy, script.src, payload.pageUrl, script);
    return allowance !== 'allowed' &&
      !isNonceComparable &&
      script.nonce !== undefined &&
      hasNonceSource(policy)
      ? 'unverified-nonce'
      : allowance;
  };

  return {
    status: 'enforced',
    allows: (directive, url) =>
      policies.every((policy) => isUrlAllowedByCsp(policy, directive, url, payload.pageUrl)),
    scriptAllowance: (script) =>
      combineScriptAllowances(policies.map((policy) => scriptAllowanceUnder(policy, script))),
    governing,
    restrictive: (directive) =>
      governing(directive).find(
        (sources): sources is GoverningSources => sources !== null && !isAnySourceAllowed(sources)
      ),
    declares: (directive) => policies.some((policy) => policy.directives[directive] !== undefined),
  };
}
