import { describe, expect, it } from 'vitest';
import type { ObservedResponse } from '../../../src/background/scan-browser';
import { runScan } from '../../../src/background/scan-orchestrator';
import {
  makeAdyenMetadata,
  makeHeader,
  makePageExtract,
  makeCapturedCheckoutConfig,
} from '../../fixtures/makeScanPayload';
import { createFakeScanBrowser, framesOf } from '../../fixtures/fakeScanBrowser';

const TAB_ID = 1;

function configuredExtract(
  overrides: Parameters<typeof makePageExtract>[0] = {}
): ReturnType<typeof makePageExtract> {
  return makePageExtract({
    observedConfig: { captured: makeCapturedCheckoutConfig() },
    ...overrides,
  });
}

describe('runScan sequencing', () => {
  it('captures network first, waits for the tab and settles before extracting', async () => {
    const browser = createFakeScanBrowser({
      extractions: [framesOf(configuredExtract())],
      release: { latest: '6.40.0', releaseDates: {} },
    });

    const result = await runScan(TAB_ID, browser);

    expect(browser.calls.slice(0, 4)).toEqual([
      'captureNetwork',
      'getReleaseInfo',
      `waitForTabComplete:${TAB_ID}`,
      'extractFrames',
    ]);
    expect(browser.sleeps[0]).toBe(2000);
    expect(result.payload.versionInfo.latest).toBe('6.40.0');
    expect(result.scannedAt).toBe('2026-09-28T00:00:02.000Z');
    expect(browser.networkStops).toBeGreaterThan(0);
  });

  it('retries extraction while the SDK is loading until configuration appears', async () => {
    const loading = makePageExtract({ adyenMetadata: makeAdyenMetadata() });
    const ready = makePageExtract({
      adyenMetadata: makeAdyenMetadata(),
      observedConfig: { captured: makeCapturedCheckoutConfig() },
    });
    const browser = createFakeScanBrowser({
      extractions: [framesOf(loading), framesOf(loading), framesOf(ready)],
    });

    const result = await runScan(TAB_ID, browser);

    expect(browser.calls.filter((call) => call === 'extractFrames')).toHaveLength(3);
    expect(browser.sleeps).toEqual([2000, 500, 500]);
    expect(result.payload.page.observedConfig.captured).not.toBeNull();
  });

  it('gives up retrying after the extraction deadline', async () => {
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(makePageExtract({ scripts: [{ src: 'https://merchant.example/adyen.js' }] })),
      ],
    });

    await runScan(TAB_ID, browser);

    expect(browser.calls.filter((call) => call === 'extractFrames')).toHaveLength(9);
    expect(browser.sleeps.slice(1)).toEqual(Array.from({ length: 8 }, () => 500));
  });

  it('does not retry when there is no sign of the SDK', async () => {
    const browser = createFakeScanBrowser({ extractions: [framesOf(makePageExtract())] });

    await runScan(TAB_ID, browser);

    expect(browser.calls.filter((call) => call === 'extractFrames')).toHaveLength(1);
    expect(browser.sleeps).toEqual([2000]);
  });

  it('waits for configuration when a bundled SDK shows only its card iframes', async () => {
    const iframesOnly = makePageExtract({ iframes: [{ name: 'adyen-card', src: 'about:blank' }] });
    const configured = makePageExtract({
      iframes: [{ name: 'adyen-card', src: 'about:blank' }],
      observedConfig: { component: { locale: 'nl-NL' } },
    });
    const browser = createFakeScanBrowser({
      extractions: [framesOf(iframesOnly), framesOf(configured)],
    });

    const result = await runScan(TAB_ID, browser);

    expect(browser.calls.filter((call) => call === 'extractFrames')).toHaveLength(2);
    expect(result.payload.page.observedConfig.component).toEqual({ locale: 'nl-NL' });
  });

  it('stops network capture when the tab never loads', async () => {
    const browser = createFakeScanBrowser({ tabLoadError: new Error('Tab 1 did not load') });

    await expect(runScan(TAB_ID, browser)).rejects.toThrow('Tab 1 did not load');
    expect(browser.networkStops).toBe(1);
  });

  it('reads the version from same-origin bundle text through the port', async () => {
    const bundle = 'https://example.com/main.js';
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(
          configuredExtract({
            scripts: [{ src: bundle }],
          })
        ),
      ],
      scriptTexts: { [bundle]: '/* @adyen/adyen-web 6.20.0 */' },
    });

    const result = await runScan(TAB_ID, browser);

    expect(browser.calls).toContain(`fetchScriptText:${bundle}`);
    expect(result.payload.versionInfo).toMatchObject({ detected: '6.20.0', source: 'bundle' });
  });
});

function response(
  url: string,
  type = 'xmlhttprequest',
  overrides: Partial<ObservedResponse> = {}
): ObservedResponse {
  return { url, type, statusCode: 200, headers: [], ...overrides };
}

describe('runScan document headers', () => {
  const captured = [makeHeader('content-security-policy', "default-src 'self'")];
  const probed = [makeHeader('x-content-type-options', 'nosniff')];
  const topDocument = response('https://merchant.example/', 'main_frame', { headers: captured });
  const embedded = framesOf(
    makePageExtract({ pageUrl: 'https://merchant.example/' }),
    configuredExtract({
      pageUrl: 'https://merchant.example/embedded',
    })
  );

  it('uses the headers of the tab response when checkout runs in the top document', async () => {
    const browser = createFakeScanBrowser({
      extractions: [framesOf(configuredExtract())],
      network: { responses: [topDocument] },
      documentHeaders: probed,
    });

    const result = await runScan(TAB_ID, browser);

    expect(result.payload.documentHeaders).toEqual({
      status: 'observed',
      url: 'https://merchant.example/',
      source: 'captured',
      headers: captured,
    });
    expect(browser.calls.some((call) => call.startsWith('fetchDocumentHeaders'))).toBe(false);
  });

  it('fetches the checkout document when checkout is embedded in an iframe', async () => {
    const browser = createFakeScanBrowser({
      extractions: [embedded],
      network: { responses: [topDocument] },
      documentHeaders: probed,
    });

    const result = await runScan(TAB_ID, browser);

    expect(browser.calls).toContain('fetchDocumentHeaders:https://merchant.example/embedded');
    expect(result.payload.documentHeaders).toEqual({
      status: 'observed',
      url: 'https://merchant.example/embedded',
      source: 'fetched',
      headers: probed,
    });
  });

  it('reports embedded checkout headers as unavailable when the fetch fails, even if the top document loaded', async () => {
    const browser = createFakeScanBrowser({
      extractions: [embedded],
      network: { responses: [topDocument] },
    });

    const result = await runScan(TAB_ID, browser);

    expect(result.payload.documentHeaders).toEqual({ status: 'unavailable' });
    const csp = result.checks.find((check) => check.id === 'security-csp-present');
    expect(csp?.severity).toBe('skip');
  });

  it('fetches the document when no main-frame headers were captured', async () => {
    const browser = createFakeScanBrowser({
      extractions: [framesOf(makePageExtract())],
      network: { responses: [response('https://example.com/checkout', 'main_frame')] },
      documentHeaders: probed,
    });

    const result = await runScan(TAB_ID, browser);

    expect(result.payload.documentHeaders).toMatchObject({ source: 'fetched', headers: probed });
  });
});

describe('runScan captured traffic', () => {
  it('keeps main-document and Adyen responses, filling in what the page reports itself', async () => {
    const sdk = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.30.0/adyen.js';
    const sessions =
      'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/CS1/setup?clientKey=test_X';
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(
          makePageExtract({
            scripts: [{ src: sdk }, { src: '' }],
            links: [
              { href: 'https://example.com/styles.css', rel: 'stylesheet' },
              { href: 'https://example.com/icon.png', rel: 'icon' },
            ],
            observedRequests: [
              { url: sessions, initiatorType: 'fetch', responseStatus: 401 },
              { url: 'https://example.com/other.js', initiatorType: 'script' },
              // A page that tampers with its extraction can report any JSON value as a status.
              {
                url: 'https://example.com/forged.js',
                initiatorType: 'script',
                responseStatus: '<b>200</b>' as unknown as number,
              },
            ],
          })
        ),
      ],
      network: {
        responses: [
          response('https://example.com/checkout', 'main_frame'),
          response(sdk, 'script', { statusCode: 200 }),
          response('https://checkoutshopper-test.cdn.adyen.com/x.css', 'stylesheet'),
          response('https://checkoutshopper-test.cdn.adyen.com/logo.svg', 'image'),
          response('https://fonts.example/font.woff2', 'font'),
        ],
      },
    });

    const { payload, checks } = await runScan(TAB_ID, browser);
    const byUrl = (url: string): unknown =>
      payload.capturedRequests.filter((request) => request.url === url);

    expect(byUrl(sdk)).toEqual([
      { url: sdk, type: 'script', responseHeaders: [], statusCode: 200 },
    ]);
    expect(byUrl('https://checkoutshopper-test.cdn.adyen.com/x.css')).toMatchObject([
      { type: 'stylesheet' },
    ]);
    expect(byUrl('https://checkoutshopper-test.cdn.adyen.com/logo.svg')).toMatchObject([
      { type: 'other' },
    ]);
    expect(byUrl('https://example.com/checkout')).toMatchObject([
      { type: 'main_frame', statusCode: 200 },
    ]);
    expect(byUrl('https://fonts.example/font.woff2')).toEqual([]);
    expect(byUrl('')).toEqual([]);
    expect(byUrl('https://example.com/styles.css')).toMatchObject([{ type: 'stylesheet' }]);
    expect(byUrl('https://example.com/icon.png')).toMatchObject([{ type: 'other' }]);
    expect(byUrl('https://example.com/other.js')).toMatchObject([
      { type: 'script', statusCode: 0 },
    ]);
    expect(byUrl('https://example.com/forged.js')).toMatchObject([{ statusCode: 0 }]);
    expect(byUrl(sessions)).toMatchObject([{ type: 'other', statusCode: 401 }]);
    expect(checks.find((check) => check.id === 'auth-client-key-rejected')?.severity).toBe('fail');
  });

  it('reads SDK fields from Adyen analytics bodies, so an analytics session means Sessions flow', async () => {
    const analytics = 'https://checkoutanalytics-test.adyen.com/checkoutanalytics/v3/analytics';
    const browser = createFakeScanBrowser({
      extractions: [framesOf(makePageExtract())],
      network: {
        posts: [
          { url: analytics, body: JSON.stringify({ flavor: 'dropin', version: '6.30.0' }) },
          { url: analytics, body: JSON.stringify({ sessionId: 'S1', flavor: '', extra: 'x' }) },
          { url: analytics, body: '{not json' },
          { url: analytics, body: '"dropin"' },
          { url: 'https://merchant.example/log', body: JSON.stringify({ flavor: 'custom' }) },
        ],
      },
    });

    const { payload, attributes } = await runScan(TAB_ID, browser);

    expect(payload.analytics?.sdk).toEqual({
      flavor: 'dropin',
      version: '6.30.0',
      sessionId: 'S1',
    });
    expect(attributes.flow).toMatchObject({
      value: 'sessions',
      signals: { hasAnalyticsSessionId: true },
    });
    expect(attributes.flavor).toEqual({ value: 'Drop-in', source: 'analytics' });
  });

  it('folds analytics bodies seen on the network after the analytics the page reported', async () => {
    const analytics = 'https://checkoutanalytics-test.adyen.com/checkoutanalytics/v3/analytics';
    const pageAnalytics = {
      sdk: { flavor: 'dropin', version: '6.30.0' },
      rendered: [{ type: 'paypal', showPayButton: false }],
      paymentMethods: ['paypal'],
    };
    const browser = createFakeScanBrowser({
      extractions: [framesOf(makePageExtract({ analytics: pageAnalytics }))],
      network: {
        posts: [
          {
            url: analytics,
            body: JSON.stringify({
              version: '6.31.0',
              info: [
                { type: 'rendered', component: 'paypal', configData: { showPayButton: true } },
              ],
            }),
          },
        ],
      },
    });

    const { payload } = await runScan(TAB_ID, browser);

    expect(payload.page.analytics).toEqual(pageAnalytics);
    expect(payload.analytics).toEqual({
      sdk: { flavor: 'dropin', version: '6.31.0' },
      rendered: [{ type: 'paypal', showPayButton: true }],
      paymentMethods: ['paypal'],
    });
  });

  it('reports no analytics when no analytics body reported anything', async () => {
    const browser = createFakeScanBrowser({ extractions: [framesOf(makePageExtract())] });

    const { payload } = await runScan(TAB_ID, browser);

    expect(payload.analytics).toBeNull();
  });
});

describe('runScan frames', () => {
  it('scans the Checkout page merged from every frame', async () => {
    const adyenMetadata = makeAdyenMetadata({ version: '6.30.0' });
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(
          makePageExtract({
            adyenMetadata,
            pageUrl: 'https://merchant.example/',
          }),
          configuredExtract({
            pageUrl: 'https://merchant.example/embedded-checkout',
            isInsideIframe: true,
          })
        ),
      ],
    });

    const { payload } = await runScan(TAB_ID, browser);

    expect(payload.page.pageUrl).toBe('https://merchant.example/embedded-checkout');
    expect(payload.page.checkoutInIframe).toBe(true);
    expect(payload.versionInfo.detected).toBe('6.30.0');
  });

  it('fails when no frame returned an extraction result', async () => {
    const browser = createFakeScanBrowser({ extractions: [framesOf(null)] });

    await expect(runScan(9, browser)).rejects.toThrow(
      'Page extraction returned no frame results for tab 9'
    );
    expect(browser.networkStops).toBeGreaterThan(0);
  });
});

describe('runScan Apple Pay domain', () => {
  const FILE = 'https://pay.merchant.com/.well-known/apple-developer-merchantid-domain-association';
  const live = makeCapturedCheckoutConfig({ clientKey: 'live_XXXX', environment: 'live' });

  it('checks the association file where a frame runs Apple Pay, and the checks read the result', async () => {
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(
          makePageExtract({
            pageUrl: 'https://shop.merchant.com/',
            observedConfig: { captured: live },
          }),
          makePageExtract({
            pageUrl: 'https://pay.merchant.com/checkout',
            isInsideIframe: true,
            walletComponents: ['applepay'],
          })
        ),
      ],
      files: { [FILE]: { status: 'redirected' } },
    });

    const { payload, checks } = await runScan(TAB_ID, browser);

    expect(browser.calls.filter((call) => call.startsWith('probeFile:'))).toEqual([
      `probeFile:${FILE}`,
      `probeFile:${FILE}.txt`,
    ]);
    expect(payload.applePayDomain).toEqual({
      hostname: 'pay.merchant.com',
      basis: 'the checkout iframe that runs Apple Pay',
      certificate: 'adyen',
      status: 'fail',
      message: 'The file URL redirected. Serve the file directly at the exact URL.',
    });
    expect(checks.find(({ id }) => id === 'wallet-apple-pay-domain')).toMatchObject({
      severity: 'warn',
      title: 'Apple Pay domain association file check failed on pay.merchant.com.',
    });
  });

  it('requests no file where no frame runs Apple Pay', async () => {
    const browser = createFakeScanBrowser({
      extractions: [
        framesOf(
          makePageExtract({
            pageUrl: 'https://shop.merchant.com/',
            observedConfig: { captured: live },
            walletComponents: ['googlepay'],
          })
        ),
      ],
    });

    const { payload } = await runScan(TAB_ID, browser);

    expect(browser.calls.some((call) => call.startsWith('probeFile:'))).toBe(false);
    expect(payload.applePayDomain).toBeUndefined();
  });
});
