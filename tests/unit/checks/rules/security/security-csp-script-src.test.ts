import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { ScanPayload, ScriptTag } from '../../../../../src/shared/types';
import {
  makeScanPayload,
  makeHeader,
  makeCheckoutPage,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspScriptSource = requireCheck(ALL_CHECKS, 'security-csp-script-src');

function runScriptSource(
  csp: string,
  scripts: ScriptTag[]
): ReturnType<typeof cspScriptSource.run> {
  const documentHeaders = makeDocumentHeaders([makeHeader('content-security-policy', csp)]);
  return cspScriptSource.run(
    makeScanPayload({ page: makeCheckoutPage({ scripts }), documentHeaders })
  );
}

describe('security-csp-script-src', () => {
  const page = makeCheckoutPage({
    scripts: [
      { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js' },
    ],
  });

  it('passes when Adyen CDN is in script-src', () => {
    const payload = makeScanPayload({
      page,
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "script-src 'self' https://checkoutshopper-test.adyen.com"
        ),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('pass');
  });

  it('passes when Adyen CDN is in default-src', () => {
    const payload = makeScanPayload({
      page,
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self' https://checkoutshopper-test.adyen.com"
        ),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('pass');
  });

  it('warns when Adyen CDN is missing from script-src', () => {
    const payload = makeScanPayload({
      page,
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    const result = cspScriptSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('does not allow an observed Adyen checkout script');
    expect(result.detail).not.toContain('PCI');
  });

  it('warns when script-src contains lookalike domains but not Adyen', () => {
    const payload = makeScanPayload({
      page,
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "script-src 'self' https://notadyen.com"),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('warn');
  });

  it('returns skip when no CSP present', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspScriptSource.run(payload).severity).toBe('skip');
  });

  it('honors explicit script-src over an allowing default-src', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js' },
        ],
      }),
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src https:; script-src 'self'"),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('warn');
  });

  it('requires each enforced CSP header to allow the observed Adyen script', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js' },
        ],
      }),
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'script-src https://*.adyen.com'),
        makeHeader('content-security-policy', "script-src 'self'"),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('warn');
  });

  it("passes a strict CSP with a listed nonce, and asks for review when 'strict-dynamic' decides", () => {
    const strictPolicy = makeDocumentHeaders([
      makeHeader(
        'content-security-policy',
        "script-src 'nonce-r4nd0m' 'strict-dynamic' https://checkoutshopper-test.adyen.com"
      ),
    ]);
    const sdk = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js';
    const nonced = makeScanPayload({
      page: makeCheckoutPage({ scripts: [{ src: sdk, nonce: 'r4nd0m' }] }),
      documentHeaders: strictPolicy,
    });
    const hostListedOnly = makeScanPayload({ page, documentHeaders: strictPolicy });

    expect(cspScriptSource.run(nonced).severity).toBe('pass');
    // Allowed only if a trusted script inserted it, which the page does not show.
    expect(cspScriptSource.run(hostListedOnly)).toMatchObject({
      severity: 'notice',
      impact: 'manual',
    });
  });

  it('takes a nonced script as allowed when refetched headers carry a different nonce', () => {
    const sdk = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js';
    const refetched = (csp: string): ScanPayload['documentHeaders'] => ({
      status: 'observed',
      url: 'https://example.com/checkout',
      source: 'fetched',
      headers: [makeHeader('content-security-policy', csp)],
    });
    const nonced = makeCheckoutPage({ scripts: [{ src: sdk, nonce: 'from-the-tab' }] });
    const run = (
      documentHeaders: ScanPayload['documentHeaders'],
      scriptPage = nonced
    ): ReturnType<typeof cspScriptSource.run> =>
      cspScriptSource.run(makeScanPayload({ page: scriptPage, documentHeaders }));
    const tabResponse = makeDocumentHeaders([
      makeHeader('content-security-policy', "script-src 'nonce-other'"),
    ]);

    const assumed = run(refetched("script-src 'nonce-from-the-refetch' 'strict-dynamic'"));
    expect(assumed.severity).toBe('pass');
    expect(assumed.title).toContain('assuming their nonce matches');
    expect(assumed.detail).toContain('cannot be compared');
    // The tab's own response shows the nonce the page loaded with, so it is compared exactly.
    expect(run(tabResponse).severity).toBe('warn'); // A policy without nonce sources, or a script without a nonce, is read as before.
    expect(run(refetched("script-src 'self'")).severity).toBe('warn');
    expect(run(refetched("script-src 'nonce-x'"), page).severity).toBe('warn');
    expect(run(refetched("script-src 'self' https://checkoutshopper-test.adyen.com")).title).toBe(
      'CSP allows the observed Adyen checkout scripts.'
    );
  });

  it('passes an Adyen script allowed by its integrity hash, and blocks one any policy blocks', () => {
    const sdk = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js';
    const hashed = makeCheckoutPage({ scripts: [{ src: sdk, integrity: 'sha384-H4sh' }] });
    const withPolicies = (...policies: string[]): ReturnType<typeof makeScanPayload> =>
      makeScanPayload({
        page: hashed,
        documentHeaders: makeDocumentHeaders(
          policies.map((policy) => makeHeader('content-security-policy', policy))
        ),
      });

    expect(cspScriptSource.run(withPolicies("script-src 'sha384-H4sh'")).severity).toBe('pass');
    expect(
      cspScriptSource.run(withPolicies("script-src 'strict-dynamic'", "script-src 'self'")).severity
    ).toBe('warn');
    expect(
      cspScriptSource.run(withPolicies("script-src 'strict-dynamic'", 'script-src https:')).severity
    ).toBe('notice');
  });

  it('requires all policies in a combined CSP header to allow the script', () => {
    const payload = makeScanPayload({
      page,
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "script-src https://*.adyen.com, script-src 'self'"),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('warn');
  });

  it('checks the scripts Adyen Web inserts for payment methods, also for npm installs', () => {
    const googlePay = { src: 'https://pay.google.com/gp/p/js/pay.js' };
    const sdk = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js';
    const npmBlocked = runScriptSource("script-src 'self'", [
      { src: 'https://merchant.example/app.js' },
      googlePay,
    ]);
    expect(npmBlocked.severity).toBe('warn');
    expect(npmBlocked.title).toBe(
      'CSP can block scripts that Adyen Web loads for payment methods.'
    );
    expect(npmBlocked.detail).toContain('Google Pay (https://pay.google.com)');
    expect(runScriptSource("script-src 'self' https://pay.google.com", [googlePay]).severity).toBe(
      'pass'
    );
    // Adyen Web inserts the script itself, so 'strict-dynamic' extends its trust to it.
    expect(
      runScriptSource("script-src 'strict-dynamic' 'nonce-n'", [
        { src: sdk, nonce: 'n' },
        googlePay,
      ]).severity
    ).toBe('pass');

    const bothBlocked = runScriptSource("script-src 'self'", [
      { src: sdk },
      googlePay,
      { ...googlePay },
    ]);
    expect(bothBlocked.title).toBe('CSP can block an observed Adyen checkout script.');
    expect(bothBlocked.detail).toContain(
      'also blocks the scripts Adyen Web loads for Google Pay (https://pay.google.com),'
    );
  });

  it('skips the Adyen CDN script requirement for npm-only pages', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: { version: '6.31.0' },
        scripts: [{ src: 'https://merchant.example/app.js' }],
      }),
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "script-src 'self'"),
      ]),
    });
    expect(cspScriptSource.run(payload).severity).toBe('skip');
  });
});
