import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_GLOBALS } from '../../../src/shared/constants';
import {
  createShadowRootRecord,
  recordAttachedShadowRoot,
  recordElementInternals,
} from '../../../src/shared/shadow-root-record';
import type { PageExtractResult } from '../../../src/shared/types';

const pageGlobals = globalThis as unknown as Record<string, unknown>;

function patchedToJson(): string {
  return 'patched';
}
/**
Shaped like an Adyen API key (`AQ…==-…=-…`) without being one.
*/
const FAKE_API_KEY = `AQE${'x'.repeat(40)}==-${'y'.repeat(12)}=-${'z'.repeat(6)}`;

interface VnodeElement extends Element {
  __k?: unknown;
}

/**
Runs the page extractor in the current document and reads back the result it publishes.
*/
async function extractPage(): Promise<PageExtractResult> {
  vi.resetModules();
  await import('../../../src/content/page-extractor');
  const json = pageGlobals[PAGE_GLOBALS.pageExtractResultJson];
  if (typeof json !== 'string') throw new TypeError('The page extractor published no result');
  return JSON.parse(json) as PageExtractResult;
}

function coreOptions(options: unknown): unknown {
  return { __c: { props: { core: { options } } } };
}

/**
Mounts a Drop-in whose outer element carries a Preact vnode tree, like a mounted Adyen Web root.
*/
function mountDropin(tree: unknown, parent: ParentNode = document.body): Element {
  const mount = document.createElement('div');
  mount.innerHTML = '<div class="adyen-checkout__dropin"></div>';
  (mount as VnodeElement).__k = tree;
  parent.append(mount);
  return mount;
}

function addStyleSheet(css: string): CSSStyleSheet {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  if (style.sheet === null) throw new Error('Expected a parsed stylesheet');
  return style.sheet;
}

beforeEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
  for (const key of Object.values(PAGE_GLOBALS)) Reflect.deleteProperty(pageGlobals, key);
  Reflect.deleteProperty(pageGlobals, 'AdyenWebMetadata');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('page extractor in an iframe', () => {
  it('reports a same-origin parent', async () => {
    vi.spyOn(globalThis, 'top', 'get').mockReturnValue(null);
    await expect(extractPage()).resolves.toMatchObject({
      isInsideIframe: true,
      isParentSameOrigin: true,
    });
  });

  it('reports a cross-origin parent, whose location cannot be read', async () => {
    vi.spyOn(globalThis, 'top', 'get').mockReturnValue(null);
    vi.spyOn(globalThis, 'parent', 'get').mockReturnValue({
      get location(): never {
        throw new DOMException('Blocked a frame', 'SecurityError');
      },
    } as unknown as Window);
    await expect(extractPage()).resolves.toMatchObject({
      isInsideIframe: true,
      isParentSameOrigin: false,
    });
  });
});

describe('page extractor', () => {
  it('publishes the selected document Bancontact-only form signal', async () => {
    document.body.innerHTML = `
      <div class="adyen-checkout__payment-method--bcmc">
        <div class="adyen-checkout__card-input"><div class="adyen-checkout__card__form"></div></div>
      </div>`;
    await expect(extractPage()).resolves.toMatchObject({
      hasNewCardFormDOM: true,
      hasOnlyBancontactFormDOM: true,
    });
  });

  it('publishes a durable fingerprint sighting without a live iframe', async () => {
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = { deviceFingerprintObserved: true };
    await expect(extractPage()).resolves.toMatchObject({
      deviceFingerprintObserved: true,
      iframes: [],
    });
  });
  it('publishes the wallets shown in the DOM and the Adyen Web errors of the capture record', async () => {
    const thrownErrors = [{ name: 'IMPLEMENTATION_ERROR', message: 'Missing merchantId' }];
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = { thrownErrors };
    document.body.innerHTML = `
      <apple-pay-button></apple-pay-button>
      <div class="adyen-checkout__paywithgoogle"><button></button></div>`;
    await expect(extractPage()).resolves.toMatchObject({
      thrownErrors,
      walletBrowser: { shown: ['applepay', 'googlepay'] },
    });
    document.body.innerHTML = '<div class="adyen-checkout__payment-method--googlepay"></div>';
    await expect(extractPage()).resolves.toMatchObject({ walletBrowser: { shown: ['googlepay'] } });
  });

  it('publishes legacy API evidence from the capture record', async () => {
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = { legacyCheckoutApi: true };
    await expect(extractPage()).resolves.toMatchObject({ legacyCheckoutApi: true });
  });

  it('publishes legacy API evidence from an unwrapped v5 mounted tree', async () => {
    mountDropin({ __c: { props: { _parentInstance: { options: {} } } } });
    await expect(extractPage()).resolves.toMatchObject({ legacyCheckoutApi: true });
  });

  it('reports an empty top-level page', async () => {
    await expect(extractPage()).resolves.toEqual({
      adyenMetadata: null,
      observedConfig: { captured: null, component: null, inferred: {} },
      scripts: [],
      links: [],
      iframes: [],
      observedRequests: [],
      adyenStyles: { classOverrideCount: 0, classOverrideSelectors: [], customPropertyCount: 0 },
      walletBrowser: {},
      isInsideIframe: false,
      pageUrl: globalThis.location.href,
      pageProtocol: globalThis.location.protocol,
    });
  });

  it.each([
    [
      { version: 6, bundleType: 'umd', variants: ['card', 3], secret: 'x' },
      { bundleType: 'umd', variants: ['card'] },
    ],
    ['6.31.0', null],
  ])('keeps only typed SDK metadata fields from %j', async (metadata, expected) => {
    pageGlobals['AdyenWebMetadata'] = metadata;

    const page = await extractPage();
    expect(page.adyenMetadata).toEqual(expected);
  });

  it('serialises plainly on pages that give built-in prototypes a toJSON, as Prototype.js does', async () => {
    // eslint-disable-next-line no-extend-native -- Reproduces Prototype.js, which patches Array.prototype.
    Object.defineProperty(Array.prototype, 'toJSON', {
      value: patchedToJson,
      configurable: true,
      writable: true,
    });
    try {
      document.body.innerHTML = '<script src="https://shop.example/app.js"></script>';

      const page = await extractPage();
      expect(Array.isArray(page.scripts)).toBe(true);
      expect(Object.getOwnPropertyDescriptor(Array.prototype, 'toJSON')?.value).toBe(patchedToJson);
    } finally {
      Reflect.deleteProperty(Array.prototype, 'toJSON');
    }
  });

  it('reads the capture record and SDK metadata from page globals', async () => {
    pageGlobals['AdyenWebMetadata'] = { version: '6.31.0', bundleType: 'esm' };
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
      captured: { options: { clientKey: 'test_KEY', onSubmit: 'checkout' }, complete: true },
      inferred: { 'adyen-request': { locale: 'nl-NL' }, 'page-json': { countryCode: 'NL' } },
      initCount: 2,
    };

    await expect(extractPage()).resolves.toMatchObject({
      adyenMetadata: { version: '6.31.0', bundleType: 'esm' },
      observedConfig: {
        captured: { options: { clientKey: 'test_KEY', onSubmit: 'checkout' }, complete: true },
        inferred: { 'adyen-request': { locale: 'nl-NL' }, 'page-json': { countryCode: 'NL' } },
      },
      checkoutInitCount: 2,
    });
  });

  it('publishes the analytics of the capture record when they report anything', async () => {
    const analytics = {
      sdk: { flavor: 'dropin' },
      rendered: [{ type: 'paypal', showPayButton: false }],
      paymentMethods: ['paypal'],
    };
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = { analytics };
    await expect(extractPage()).resolves.toMatchObject({ analytics });

    pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
      analytics: { sdk: {}, rendered: [], paymentMethods: [] },
    };
    await expect(extractPage()).resolves.not.toHaveProperty('analytics');
  });

  it('tolerates a capture record that page scripts overwrote', async () => {
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
      captured: { options: 'x' },
      inferred: { 'adyen-request': {}, 'page-json': 'x' },
      initCount: 'many',
    };

    const page = await extractPage();

    expect(page).toMatchObject({
      observedConfig: { captured: null, inferred: {} },
    });
    expect(page).not.toHaveProperty('checkoutInitCount');
  });

  it('publishes the wallet components created in this frame', async () => {
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = { walletComponents: ['applepay', 'googlepay'] };
    await expect(extractPage()).resolves.toMatchObject({
      walletComponents: ['applepay', 'googlepay'],
    });
  });

  it('collects script, stylesheet and iframe tags with their security attributes', async () => {
    document.body.innerHTML = `
      <script src="https://checkoutshopper-live.cdn.adyen.com/sdk/adyen.js"
        integrity="sha384-abc" crossorigin="anonymous" data-blockingmode="auto"
        nonce="r4nd0m"></script>
      <script src="https://merchant.example/app.js" integrity="" nonce=""></script>
      <script>window.inline = true;</script>
      <link rel="stylesheet" href="https://checkoutshopper-live.cdn.adyen.com/sdk/adyen.css"
        integrity="sha384-def" crossorigin="anonymous">
      <link rel="preconnect" href="https://checkoutshopper-live.adyen.com">
      <iframe name="adyen-card" src="https://checkoutshopper-live.adyen.com/card.html"
        referrerpolicy="origin"></iframe>
      <iframe name=""></iframe>`;

    const page = await extractPage();

    expect(page.scripts).toEqual([
      {
        src: 'https://checkoutshopper-live.cdn.adyen.com/sdk/adyen.js',
        integrity: 'sha384-abc',
        crossorigin: 'anonymous',
        blockingMode: 'auto',
        nonce: 'r4nd0m',
      },
      { src: 'https://merchant.example/app.js' },
    ]);
    expect(page.links).toEqual([
      {
        href: 'https://checkoutshopper-live.cdn.adyen.com/sdk/adyen.css',
        rel: 'stylesheet',
        integrity: 'sha384-def',
        crossorigin: 'anonymous',
      },
      { href: 'https://checkoutshopper-live.adyen.com/', rel: 'preconnect' },
    ]);
    expect(page.iframes).toEqual([
      {
        name: 'adyen-card',
        src: 'https://checkoutshopper-live.adyen.com/card.html',
      },
      {},
    ]);
  });

  it('reads CSP meta tags of the head, which browsers enforce, and nothing else', async () => {
    document.head.innerHTML = `
      <meta http-equiv="Content-Security-Policy" content="script-src 'self'">
      <meta http-equiv="content-security-policy" content=" ">
      <meta http-equiv="Content-Security-Policy-Report-Only" content="img-src 'none'">`;
    document.body.innerHTML =
      '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'">';

    await expect(extractPage()).resolves.toMatchObject({ metaCsp: ["script-src 'self'"] });
  });

  it('flags a rendered Drop-in, a new-card form, and the cardholder name field', async () => {
    document.body.innerHTML = `
      <div class="adyen-checkout__dropin">
        <div class="adyen-checkout__card-input">
          <form class="adyen-checkout__card__form">
            <div class="adyen-checkout__card__holderName"></div>
          </form>
        </div>
      </div>`;

    await expect(extractPage()).resolves.toMatchObject({
      hasDropinDOM: true,
      hasCardDOM: true,
      hasNewCardFormDOM: true,
      hasCardHolderNameDOM: true,
    });
  });

  it('does not count a stored-card form as a new-card form', async () => {
    document.body.innerHTML = `
      <div class="adyen-checkout__card-input">
        <form class="adyen-checkout__card__form adyen-checkout__card__form--oneClick"></form>
      </div>`;

    const page = await extractPage();

    expect(page.hasCardDOM).toBe(true);
    expect(page).not.toHaveProperty('hasNewCardFormDOM');
  });

  it('records Resource Timing entries with their initiator and status', async () => {
    vi.spyOn(globalThis.performance, 'getEntriesByType').mockReturnValue([
      {
        name: 'https://checkoutshopper-test.adyen.com/sdk.js',
        initiatorType: 'script',
        responseStatus: 200,
      },
      {
        name: 'https://checkoutshopper-test.adyen.com/v1/sessions',
        initiatorType: '',
        responseStatus: 0,
      },
      { name: '' },
    ] as unknown as PerformanceEntryList);

    const page = await extractPage();
    expect(page.observedRequests).toEqual([
      {
        url: 'https://checkoutshopper-test.adyen.com/sdk.js',
        initiatorType: 'script',
        responseStatus: 200,
      },
      { url: 'https://checkoutshopper-test.adyen.com/v1/sessions' },
    ]);
  });

  it('adds checkout requests the interceptor recorded after the browser buffer filled, once each', async () => {
    const sessions = {
      name: 'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions',
      initiatorType: 'fetch',
      responseStatus: 200,
    };
    const late = { name: 'https://shop.example/api/v71/payments/details', initiatorType: 'fetch' };
    vi.spyOn(globalThis.performance, 'getEntriesByType').mockReturnValue([
      sessions,
    ] as unknown as PerformanceEntryList);
    pageGlobals[PAGE_GLOBALS.observedResources] = [sessions, late, 'tampered', null];

    const page = await extractPage();
    expect(page.observedRequests).toEqual([
      { url: sessions.name, initiatorType: 'fetch', responseStatus: 200 },
      { url: late.name, initiatorType: 'fetch' },
    ]);
  });

  it('ignores a recorded-resources global the page replaced', async () => {
    vi.spyOn(globalThis.performance, 'getEntriesByType').mockReturnValue([]);
    pageGlobals[PAGE_GLOBALS.observedResources] = { length: 1 };

    const page = await extractPage();
    expect(page.observedRequests).toEqual([]);
  });

  it('records only the requests a scan reads, not other third-party resources', async () => {
    const kept = [
      'https://shop.example/api/v71/paymentMethods',
      'https://shop.example/vendor/checkoutshopper/sdk/6.31.0/adyen.js',
      'https://shop.example/static/translations/nl-NL.json',
      'https://shop.example/assets/html/K/dfp.1.0.0.html',
    ];
    const dropped = [
      'https://www.facebook.com/tr?id=1&ud[em]=hashed-email',
      'https://shop.example/img/logo.png?session=abc',
      'https://auth.example-idp.com/v1/sessions',
    ];
    vi.spyOn(globalThis.performance, 'getEntriesByType').mockReturnValue(
      [...dropped, ...kept].map((name) => ({ name })) as unknown as PerformanceEntryList
    );

    const page = await extractPage();
    expect(page.observedRequests?.map(({ url }) => url)).toEqual(kept);
  });
});

describe('page extractor mounted component configuration', () => {
  it('reads Adyen core options from a mounted Preact tree', async () => {
    mountDropin(
      coreOptions({ clientKey: 'test_TREE', countryCode: 'NL', analytics: { enabled: false } })
    );

    await expect(extractPage()).resolves.toMatchObject({
      observedConfig: {
        component: { clientKey: 'test_TREE', countryCode: 'NL', analyticsEnabled: false },
      },
      componentMountCount: 1,
    });
  });

  it('reads checkout in a closed shadow root the interceptor recorded, nested open roots included', async () => {
    const host = document.createElement('payment-widget');
    document.body.append(host);
    const closed = host.attachShadow({ mode: 'closed' });
    const innerHost = document.createElement('div');
    closed.append(innerHost);
    const open = innerHost.attachShadow({ mode: 'open' });
    mountDropin(coreOptions({ countryCode: 'PL' }), open);
    const record = createShadowRootRecord();
    recordAttachedShadowRoot(record, closed);
    pageGlobals[PAGE_GLOBALS.shadowRoots] = record;

    await expect(extractPage()).resolves.toMatchObject({
      observedConfig: { component: { countryCode: 'PL' } },
      hasDropinDOM: true,
    });
  });

  it('reads checkout in a closed root a custom element reaches through its internals', async () => {
    class PaymentPanel extends HTMLElement {
      readonly internals = this.attachInternals();
    }
    customElements.define('payment-panel-internals', PaymentPanel);
    const host = new PaymentPanel();
    document.body.append(host);
    const closed = host.attachShadow({ mode: 'closed' });
    mountDropin(coreOptions({ countryCode: 'DK' }), closed);
    const record = createShadowRootRecord();
    recordElementInternals(record, host.internals);
    pageGlobals[PAGE_GLOBALS.shadowRoots] = record;

    await expect(extractPage()).resolves.toMatchObject({
      observedConfig: { component: { countryCode: 'DK' } },
    });
  });

  it('reads a checkout mounted in a shadow root deep in the page', async () => {
    let parent: HTMLElement = document.body;
    for (let level = 0; level < 10; level += 1) {
      const child = document.createElement('section');
      parent.append(child);
      parent = child;
    }
    const shadow = parent.attachShadow({ mode: 'open' });
    mountDropin(coreOptions({ countryCode: 'SE' }), shadow);

    await expect(extractPage()).resolves.toMatchObject({
      observedConfig: { component: { countryCode: 'SE' } },
      hasDropinDOM: true,
    });
  });
});

/**
Adds an inline script the browser does not run, holding the value as data.
*/
function appendInlineData(value: string): void {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.textContent = JSON.stringify({ value });
  document.body.append(script);
}

describe('page extractor API key exposure', () => {
  it.each([
    [
      'an inline script',
      (): void => {
        const script = document.createElement('script');
        script.textContent = `const key = '${FAKE_API_KEY}';`;
        document.body.append(script);
      },
    ],
    [
      'captured configuration',
      (): void => {
        pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
          captured: { options: { clientKey: FAKE_API_KEY }, complete: false },
        };
      },
    ],
    [
      'inferred configuration',
      (): void => {
        pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
          inferred: { 'page-json': { clientKey: FAKE_API_KEY } },
        };
      },
    ],
  ])('detects an Adyen API key in %s', async (_label, expose) => {
    expose();

    await expect(extractPage()).resolves.toMatchObject({ apiKeyDetected: true });
  });

  // The first segment's base64 padding follows the length of the API credential's user name.
  it.each([
    ['one padding character', `AQE${'x'.repeat(41)}=-${'y'.repeat(43)}=-i1i${'z'.repeat(6)}`],
    ['no padding', `AQE${'x'.repeat(42)}-${'y'.repeat(43)}=-i1i${'z'.repeat(6)}`],
    [
      'a token that starts with a symbol',
      `AQE${'x'.repeat(40)}==-${'y'.repeat(43)}=-#${'z'.repeat(6)}`,
    ],
    ['the adylive format', 'adylivea1B2c3D4e5F6g7H8j9K2m31_3mJr7A'],
    ['the adytest format', 'adytesta1B2c3D4e5F6g7H8j9K2m312_3mJr7A'],
  ])('detects an API key with %s', async (_label, key) => {
    appendInlineData(key);

    await expect(extractPage()).resolves.toMatchObject({ apiKeyDetected: true });
  });

  it.each([
    ['a dash-separated base64 value without the signature segment', `AQE${'x'.repeat(40)}==-short`],
    ['a word that only starts like the new format', 'adylivestream-player-v2_main'],
  ])('does not flag %s', async (_label, text) => {
    appendInlineData(text);

    await expect(extractPage()).resolves.not.toHaveProperty('apiKeyDetected');
  });

  it('scans a large inline base64 blob in linear time', async () => {
    // Random-looking base64 holds many "AQ" pairs and no key delimiters.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let seed = 7;
    const blob = Array.from({ length: 3_000_000 }, () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return alphabet[(seed >>> 16) % 64];
    }).join('');
    const script = document.createElement('script');
    script.textContent = `var font = "${blob}";`;
    document.head.append(script);

    const started = performance.now();
    await expect(extractPage()).resolves.not.toHaveProperty('apiKeyDetected');
    expect(performance.now() - started).toBeLessThan(750);
  });

  it('does not flag client keys', async () => {
    pageGlobals[PAGE_GLOBALS.checkoutCapture] = {
      captured: { options: { clientKey: 'live_ABCDEFGHIJK' }, complete: true },
    };

    await expect(extractPage()).resolves.not.toHaveProperty('apiKeyDetected');
  });
});

describe('page extractor styling', () => {
  it('counts merchant class overrides, including nested rules, and custom properties', async () => {
    addStyleSheet(`
      .adyen-checkout__button { color: red; }
      :root { --adyen-sdk-color-label: #000; --adyen-sdk-color-background: #fff; color: black; }
      @media (min-width: 1px) { .adyen-checkout__input { color: blue; } }
    `);

    await expect(extractPage()).resolves.toMatchObject({
      adyenStyles: {
        classOverrideCount: 2,
        classOverrideSelectors: ['.adyen-checkout__button', '.adyen-checkout__input'],
        customPropertyCount: 2,
      },
    });
  });

  it('keeps at most five sample override selectors', async () => {
    addStyleSheet(
      Array.from({ length: 7 }, (_, index) => `.adyen-checkout__el${index} { color: red; }`).join(
        '\n'
      )
    );

    const { adyenStyles } = await extractPage();

    expect(adyenStyles.classOverrideCount).toBe(7);
    expect(adyenStyles.classOverrideSelectors).toHaveLength(5);
  });

  it("skips Adyen's own stylesheets and cross-origin sheets", async () => {
    const bundled = addStyleSheet(
      Array.from({ length: 50 }, (_, index) => `.adyen-checkout__sdk${index} { color: red; }`).join(
        '\n'
      )
    );
    const merchant = addStyleSheet('.adyen-checkout__merchant { color: red; }');
    const cdn = {
      href: 'https://checkoutshopper-live.cdn.adyen.com/sdk/adyen.css',
      cssRules: merchant.cssRules,
    };
    const crossOrigin = {
      href: 'https://fonts.example/css',
      get cssRules(): CSSRuleList {
        throw new DOMException('Cannot access rules', 'SecurityError');
      },
    };
    vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([
      bundled,
      cdn,
      crossOrigin,
      merchant,
    ] as unknown as StyleSheetList);

    await expect(extractPage()).resolves.toMatchObject({
      adyenStyles: {
        classOverrideCount: 1,
        classOverrideSelectors: ['.adyen-checkout__merchant'],
        customPropertyCount: 0,
      },
    });
  });

  it('skips rules that neither style nor group other rules', async () => {
    addStyleSheet(
      '@font-face { font-family: X; src: url(x.woff2); } .adyen-checkout__button { color: red; }'
    );

    await expect(extractPage()).resolves.toMatchObject({
      adyenStyles: { classOverrideCount: 1 },
    });
  });
});
