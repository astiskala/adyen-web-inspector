import { describe, it, expect } from 'vitest';
import { CSP_CHECKS } from '../../../src/background/checks/security-csp';
import type { CheckoutConfig, ScanPayload, ScriptTag } from '../../../src/shared/types';
import {
  makeScanPayload,
  makeHeader,
  makeCheckoutPage,
  makeCapturedCheckoutConfig,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';
import { requireCheck } from './requireCheck';

const cspPresent = requireCheck(CSP_CHECKS, 'security-csp-present');
const cspScriptSource = requireCheck(CSP_CHECKS, 'security-csp-script-src');
const cspFrameSource = requireCheck(CSP_CHECKS, 'security-csp-frame-src');
const cspConnectSource = requireCheck(CSP_CHECKS, 'security-csp-connect-src');
const cspImgSource = requireCheck(CSP_CHECKS, 'security-csp-img-src');
const cspFormAction = requireCheck(CSP_CHECKS, 'security-csp-form-action');
const cspFrameAncestors = requireCheck(CSP_CHECKS, 'security-csp-frame-ancestors');
const cspReporting = requireCheck(CSP_CHECKS, 'security-csp-reporting');

describe('csp-present', () => {
  it('passes when CSP header is present', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self'; script-src 'self' https://checkoutshopper-test.adyen.com"
        ),
      ]),
    });
    expect(cspPresent.run(payload).severity).toBe('pass');
  });

  it('passes a policy set only in a meta tag, naming what a meta tag cannot set', () => {
    const result = cspPresent.run(
      makeScanPayload({ page: makeCheckoutPage({ metaCsp: ["script-src 'self'"] }) })
    );
    expect(result.severity).toBe('pass');
    expect(result.title).toBe('Content-Security-Policy is set in a meta tag.');
    expect(result.detail).toContain('frame-ancestors');
  });

  it('warns when no CSP header', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    const result = cspPresent.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('PCI compliance');
  });

  it('names report-only CSP without counting it as enforcement or configured reporting', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('Content-Security-Policy-Report-Only', "default-src 'none'; report-to csp"),
        makeHeader('Reporting-Endpoints', 'csp="https://example.com/reports"'),
      ]),
    });
    const presence = cspPresent.run(payload);
    expect(presence.severity).toBe('warn');
    expect(presence.title).toBe('Content-Security-Policy is not enforced (report-only).');
    expect(presence.detail).toContain('does not block');
    const reporting = cspReporting.run(payload);
    expect(reporting.severity).toBe('info');
    expect(reporting.title).toBe(presence.title);
    expect(cspScriptSource.run(payload).severity).toBe('skip');
    expect(cspFrameAncestors.run(payload).severity).toBe('warn');
  });

  it('skips CSP checks when response headers could not be captured', () => {
    const payload = makeScanPayload({
      documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
    });
    expect(cspPresent.run(payload).severity).toBe('skip');
    expect(cspScriptSource.run(payload).severity).toBe('skip');
    expect(cspFrameAncestors.run(payload).severity).toBe('skip');
    expect(cspReporting.run(payload).severity).toBe('skip');
  });
});

function runScriptSource(
  csp: string,
  scripts: ScriptTag[]
): ReturnType<typeof cspScriptSource.run> {
  const documentHeaders = makeDocumentHeaders([makeHeader('content-security-policy', csp)]);
  return cspScriptSource.run(
    makeScanPayload({ page: makeCheckoutPage({ scripts }), documentHeaders })
  );
}

describe('csp-script-src', () => {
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
    expect(result.detail).toContain('PCI compliance');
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
    expect(assumed.detail).toContain('could not be compared');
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
    expect(npmBlocked.title).toBe('CSP may block scripts Adyen Web loads for payment methods.');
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
    expect(bothBlocked.title).toBe('CSP may block an observed Adyen checkout script.');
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

describe('csp-frame-src', () => {
  it('passes when frame-src wildcard is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', 'frame-src *')]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('passes when frame-src allows all HTTPS origins', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'frame-src https:'),
      ]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('warns when frame-src is restrictive', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "frame-src 'self' https://*.adyen.com"),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('PCI compliance');
  });

  it('warns that a restrictive inherited default-src blocks issuer iframes', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self' https://*.adyen.com"),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('CSP frame-src may be too restrictive for 3DS issuer iframes.');
    expect(result.detail).toContain('inherit a default-src');
  });

  it('warns that frame-src is not explicit when default-src allows HTTPS', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'default-src https:'),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('CSP frame-src/child-src is not explicitly set.');
  });

  it('warns that frame-src is not explicit when the policy has no fetch fallback', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "script-src 'self'"),
      ]),
    });
    expect(cspFrameSource.run(payload).title).toBe(
      'CSP frame-src/child-src is not explicitly set.'
    );
  });

  it('passes when child-src allows HTTPS iframes', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; child-src https:"),
      ]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('returns skip when no CSP present', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspFrameSource.run(payload).severity).toBe('skip');
  });

  it('returns skip when response headers could not be captured', () => {
    const payload = makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS });
    expect(cspFrameSource.run(payload).severity).toBe('skip');
  });
});

function withCsp(policy: string, config: Partial<CheckoutConfig> = {}): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedCheckoutConfig(config, true) },
    }),
    documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', policy)]),
  });
}

describe('csp-connect-src', () => {
  it('passes when connect-src allows the Adyen origins for the environment', () => {
    const result = cspConnectSource.run(
      withCsp(
        "connect-src 'self' https://checkoutshopper-test.adyen.com https://checkoutanalytics-test.adyen.com"
      )
    );
    expect(result.severity).toBe('pass');
  });

  it('passes with the Adyen recommended connect-src wildcard', () => {
    expect(cspConnectSource.run(withCsp("default-src 'self'; connect-src *")).severity).toBe(
      'pass'
    );
  });

  it('warns and lists blocked origins when default-src is restrictive', () => {
    const result = cspConnectSource.run(withCsp("default-src 'self'"));
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (checkout API)');
    expect(result.detail).toContain(
      'https://checkoutanalytics-test.adyen.com (checkout analytics)'
    );
    expect(result.detail).not.toContain('translations');
  });

  it('warns when a path-restricted source allows only part of the Checkout API', () => {
    const result = cspConnectSource.run(
      withCsp(
        'connect-src https://checkoutshopper-test.adyen.com/checkoutshopper/v1/ https://checkoutanalytics-test.adyen.com'
      )
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (card BIN lookups)');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com (payment status)');
    expect(result.detail).not.toContain('(checkout API)');
  });

  it('requires the regional analytics origin for regional live environments', () => {
    const result = cspConnectSource.run(
      withCsp('connect-src https://checkoutshopper-live-us.adyen.com', { environment: 'live-us' })
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutanalytics-live-us.adyen.com');
    expect(result.detail).not.toContain('checkoutshopper-live-us.adyen.com (checkout API)');
  });

  it('resolves environment names case-insensitively', () => {
    const result = cspConnectSource.run(withCsp("connect-src 'self'", { environment: 'LIVE-AU' }));
    expect(result.detail).toContain('https://checkoutshopper-live-au.adyen.com');
  });

  it('falls back to the default live endpoints for unknown environment names', () => {
    const result = cspConnectSource.run(
      withCsp("connect-src 'self'", { environment: 'production' })
    );
    expect(result.detail).toContain('https://checkoutshopper-live.adyen.com');
  });

  it('requires the CDN origin when a non-English locale loads CDN translations', () => {
    const result = cspConnectSource.run(
      withCsp(
        'connect-src https://checkoutshopper-test.adyen.com https://checkoutanalytics-test.adyen.com',
        { locale: 'nl-NL' }
      )
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.cdn.adyen.com (translations)');
  });

  it('uses the test environment from client key evidence when config has no environment', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': { clientKey: 'test_ABCDEFGHIJK' } },
        },
      }),
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "connect-src 'self'"),
      ]),
    });
    const result = cspConnectSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('https://checkoutshopper-test.adyen.com');
  });

  it('skips when the environment cannot be determined', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "connect-src 'self'"),
      ]),
    });
    expect(cspConnectSource.run(payload)).toMatchObject({
      severity: 'skip',
      detail: 'The Adyen Web environment could not be determined.',
    });
  });

  it('skips without a CSP or captured headers', () => {
    expect(cspConnectSource.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspConnectSource.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }))
        .severity
    ).toBe('skip');
  });
});

describe('csp-img-src', () => {
  it('passes when img-src allows the Adyen CDN', () => {
    expect(
      cspImgSource.run(withCsp("img-src 'self' https://checkoutshopper-test.cdn.adyen.com"))
        .severity
    ).toBe('pass');
  });

  it('passes when img-src is not restricted by the policy', () => {
    expect(cspImgSource.run(withCsp("script-src 'self'")).severity).toBe('pass');
  });

  it('warns with low impact when default-src blocks Adyen logos', () => {
    const result = cspImgSource.run(withCsp("default-src 'self'", { environment: 'live-apse' }));
    expect(result).toMatchObject({ severity: 'warn', impact: 'low' });
    expect(result.detail).toContain('https://checkoutshopper-live-apse.cdn.adyen.com (logos)');
  });

  it('skips when the environment, CSP, or headers are unavailable', () => {
    const noEnvironment = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "img-src 'self'"),
      ]),
    });
    expect(cspImgSource.run(noEnvironment).severity).toBe('skip');
    expect(cspImgSource.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspImgSource.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS })).severity
    ).toBe('skip');
  });
});

describe('csp-form-action', () => {
  it('passes when form-action is not set, even with a restrictive default-src', () => {
    const result = cspFormAction.run(withCsp("default-src 'self'"));
    expect(result).toMatchObject({ severity: 'pass', title: 'CSP does not restrict form-action.' });
  });

  it.each(['form-action *', 'form-action https:', "form-action 'self' https:"])(
    'passes when %s allows HTTPS destinations',
    (policy) => {
      expect(cspFormAction.run(withCsp(policy)).title).toBe(
        'CSP form-action allows 3DS and redirect form submissions.'
      );
    }
  );

  it('warns when form-action restricts destinations', () => {
    const result = cspFormAction.run(withCsp("form-action 'self'"));
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('does not fall back to default-src');
  });

  it('warns when any enforced policy restricts form-action', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'form-action *'),
        makeHeader('content-security-policy', "form-action 'self'"),
      ]),
    });
    expect(cspFormAction.run(payload).severity).toBe('warn');
  });

  it('skips without a CSP or captured headers', () => {
    expect(cspFormAction.run(makeScanPayload()).severity).toBe('skip');
    expect(
      cspFormAction.run(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS })).severity
    ).toBe('skip');
  });
});

describe('csp-frame-ancestors', () => {
  it('passes when frame-ancestors directive is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "frame-ancestors 'self'"),
      ]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each(['*', 'https:', 'http:', 'https://*'])(
    'warns when frame-ancestors %s lets any site frame checkout, even with X-Frame-Options',
    (source) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([
          makeHeader('content-security-policy', `frame-ancestors ${source}`),
          makeHeader('x-frame-options', 'DENY'),
        ]),
      });
      const result = cspFrameAncestors.run(payload);
      expect(result.severity).toBe('warn');
      expect(result.title).toBe('CSP frame-ancestors allows framing by any site.');
    }
  );

  it('passes when any enforced policy restricts frame-ancestors', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          'frame-ancestors *, frame-ancestors https://shop.example'
        ),
      ]),
    });
    expect(cspFrameAncestors.run(payload).title).toBe('CSP frame-ancestors directive is set.');
  });

  it('passes when X-Frame-Options header is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', 'SAMEORIGIN')]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each(['deny', ' SameOrigin '])('accepts the X-Frame-Options value %j', (value) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', value)]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each([
    [['SAMEORIGIN, SAMEORIGIN'], 'pass'],
    [['DENY', 'deny'], 'pass'],
    [['DENY, SAMEORIGIN'], 'warn'],
    [['SAMEORIGIN', 'DENY'], 'warn'],
  ])('reads repeated X-Frame-Options %j as Chromium does', (values, severity) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders(
        values.map((value) => makeHeader('x-frame-options', value))
      ),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe(severity);
  });

  it.each(['ALLOW-FROM https://partner.example', 'allowall', ''])(
    'warns when X-Frame-Options is %j, which browsers do not enforce',
    (value) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', value)]),
      });
      expect(cspFrameAncestors.run(payload).severity).toBe('warn');
    }
  );

  it('warns when neither frame-ancestors nor X-Frame-Options present', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    const result = cspFrameAncestors.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('clickjacking');
    expect(result.detail).toContain('PCI compliance');
  });

  it('warns when no headers at all', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspFrameAncestors.run(payload).severity).toBe('warn');
  });
});

describe('csp-reporting', () => {
  it('passes when report-to and Reporting-Endpoints are configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
        makeHeader('reporting-endpoints', 'csp-endpoint="https://example.com/csp-reports"'),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('pass');
  });

  it('warns when report-to is set but Reporting-Endpoints is missing', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('warn');
  });

  it('returns info when report-uri is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self'; report-uri https://reporting.example.com/csp"
        ),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('info');
  });

  it('returns info when CSP present but no reporting configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('info');
  });

  it('returns info when no CSP (check skipped)', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspReporting.run(payload).severity).toBe('info');
  });
});
