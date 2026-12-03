import { describe, expect, it } from 'vitest';
import { readImplementationAttributes } from '../../../src/shared/implementation-attributes';
import {
  makeAdyenPayload,
  makeAnalytics,
  makeCheckoutPage,
  makeRequest,
  makeScanPayload,
  makeCapturedConfig,
} from '../../fixtures/makeScanPayload';

describe('environment and region', () => {
  it.each([
    ['test', { value: 'test', source: 'config' }, { value: 'unknown', source: 'unknown' }],
    ['live-us', { value: 'live', source: 'config' }, { value: 'US', source: 'config' }],
    ['live', { value: 'live', source: 'config' }, { value: 'EU', source: 'config' }],
    ['live-in', { value: 'live-in', source: 'config' }, { value: 'IN', source: 'config' }],
    ['staging', { value: null, source: 'unknown' }, { value: 'unknown', source: 'unknown' }],
  ])('reads the configured environment %s', (environment, expectedEnvironment, expectedRegion) => {
    const { environment: environment_, region } = readImplementationAttributes(
      makeAdyenPayload({}, { environment, clientKey: 'pub.v2.ORIGIN' })
    );

    expect(environment_).toMatchObject(expectedEnvironment);
    expect(region).toMatchObject(expectedRegion);
  });

  it('falls back to the client key prefix when environment config is missing', () => {
    const { environment } = readImplementationAttributes(
      makeAdyenPayload({}, { environment: undefined, clientKey: 'live_XXXX' })
    );

    expect(environment).toMatchObject({ value: 'live', source: 'client-key', clientKey: 'live' });
  });

  it('reads the strongest client key prefix separately from the resolved environment', () => {
    const capturedConfig = makeCapturedConfig({ clientKey: 'pub.v2.ORIGIN' });
    const { environment } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            captured: capturedConfig,
            inferred: { 'adyen-request': { clientKey: 'test_INFERRED' } },
          },
        }),
      })
    );

    expect(environment).toMatchObject({ value: 'test', source: 'client-key', clientKey: null });
  });

  it('does not infer the environment from CDN-only traffic', () => {
    const { environment, region } = readImplementationAttributes(
      makeScanPayload({
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      })
    );

    expect(environment).toEqual({
      value: null,
      source: 'unknown',
      cdn: 'live',
      clientKey: null,
      network: null,
    });
    expect(region).toEqual({ value: 'unknown', source: 'unknown', cdn: 'US' });
  });

  it('reads the CDN signal from SDK assets, not risk scripts or translations', () => {
    const { environment, region } = readImplementationAttributes(
      makeScanPayload({
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live.adyen.com/checkoutshopper/assets/js/datacollection/datacollection.js'
          ),
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/translations/en-US.json',
            { type: 'other' }
          ),
          makeRequest(
            'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.css',
            {
              type: 'stylesheet',
            }
          ),
        ],
      })
    );

    expect(environment.cdn).toBe('test');
    expect(region.cdn).toBe('unknown');
  });

  it('does not attribute an Adyen import to a risk-data script alone', () => {
    const { importMethod } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          scripts: [
            {
              src: 'https://checkoutshopper-live.adyen.com/checkoutshopper/assets/js/datacollection/datacollection.js',
            },
          ],
        }),
      })
    );

    expect(importMethod).toBe('Unknown');
  });

  it.each([
    ['https://checkoutanalytics-live.adyen.com/checkoutanalytics/v3/setup', 'live', 'EU'],
    ['https://checkoutanalytics-live-us.adyen.com/checkoutanalytics/v3/setup', 'live', 'US'],
    ['https://checkoutanalytics-test.adyen.com/checkoutanalytics/v3/setup', 'test', 'unknown'],
    ['https://checkout-test.adyen.com/v71/sessions', 'test', 'unknown'],
    ['https://checkout-live.adyenpayments.com/v71/sessions', 'live', 'EU'],
    ['https://checkout-live-nea.adyenpayments.com/v71/sessions', 'live', 'NEA'],
    ['https://checkout-live-in-x.adyenpayments.com/v71/paymentMethods', 'live-in', 'IN'],
    ['https://pal-live.adyen.com/v71/payments/details', 'live', 'unknown'],
  ])('reads the network environment from %s', (url, environment, region) => {
    const attributes = readImplementationAttributes(
      makeScanPayload({ capturedRequests: [makeRequest(url)] })
    );

    expect(attributes.environment).toMatchObject({
      value: environment,
      source: 'network',
      network: environment,
    });
    expect(attributes.region.value).toBe(region);
  });

  it('reports an unknown environment without any signal', () => {
    const { environment } = readImplementationAttributes(makeScanPayload());

    expect(environment).toMatchObject({ value: null, source: 'unknown' });
  });
});

describe('integration flow', () => {
  it('does not infer advanced flow from a /payments request or analytics alone', () => {
    const fromPayments = makeScanPayload({
      capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/payments')],
    });
    const fromAnalytics = makeScanPayload({ analytics: makeAnalytics() });

    expect(readImplementationAttributes(fromPayments).flow.value).toBe('unknown');
    expect(readImplementationAttributes(fromAnalytics).flow).toMatchObject({
      value: 'unknown',
      signals: { hasAnalyticsData: true, hasCheckoutConfig: false },
    });
  });

  it('derives Sessions flow from a Sessions request and records the signal', () => {
    const { flow } = readImplementationAttributes(
      makeScanPayload({
        capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')],
      })
    );

    expect(flow).toMatchObject({ value: 'sessions', signals: { hasSessionsRequest: true } });
  });

  it('derives Advanced flow from checkout configuration', () => {
    expect(readImplementationAttributes(makeAdyenPayload()).flow.value).toBe('advanced');
  });

  it('derives Sessions flow from a captured session object', () => {
    const { flow } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { component: { hasSession: true } },
        }),
      })
    );

    expect(flow).toMatchObject({ value: 'sessions', signals: { hasSessionConfig: true } });
  });

  it('derives Advanced flow from a session with a captured onSubmit', () => {
    const { flow } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { component: { hasSession: true, onSubmit: 'component' } },
        }),
      })
    );

    expect(flow).toMatchObject({
      value: 'advanced',
      signals: { hasSessionConfig: true, hasOnSubmit: true },
    });
  });
});

describe('option-shaped page JSON', () => {
  it('does not make an SDK-loaded page look configured, active, or Components', () => {
    const attributes = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          adyenMetadata: { version: '6.31.0' },
          observedConfig: { inferred: { 'page-json': { locale: 'en-GB' } } },
        }),
      })
    );

    expect(attributes).toMatchObject({
      checkoutActivity: false,
      flow: { value: 'unknown', signals: { hasCheckoutConfig: false } },
      flavor: { value: 'Unknown', source: 'sdk-loaded-no-checkout' },
    });
  });

  it('does not turn a session object in page JSON into Sessions flow', () => {
    const capturedConfig = makeCapturedConfig({ clientKey: 'test_K' });
    const { flow } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            captured: capturedConfig,
            inferred: { 'page-json': { hasSession: true } },
          },
        }),
      })
    );

    expect(flow).toMatchObject({ value: 'advanced', signals: { hasSessionConfig: false } });
  });
});

describe('integration flavor, import method, and checkout activity', () => {
  it('reads a mounted Drop-in over a Components flavor that an earlier component reported', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_ABC' }),
        },
        hasDropinDOM: true,
      }),
      analytics: makeAnalytics({ flavor: 'components' }),
    });

    expect(readImplementationAttributes(payload).flavor).toEqual({
      value: 'Drop-in',
      source: 'dropin-dom',
    });
  });

  it('keeps the analytics flavor for a mounted Drop-in that reported itself', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasDropinDOM: true }),
      analytics: makeAnalytics({ flavor: 'dropin' }),
    });

    expect(readImplementationAttributes(payload).flavor).toEqual({
      value: 'Drop-in',
      source: 'analytics',
    });
  });

  it.each([
    [
      'analytics custom flavor',
      makeScanPayload({ analytics: makeAnalytics({ flavor: 'custom' }) }),
      { value: 'Custom', source: 'analytics' },
    ],
    [
      'a Drop-in resource URL',
      makeScanPayload({
        analytics: makeAnalytics({ flavor: 'unexpected' }),
        capturedRequests: [makeRequest('https://checkoutshopper-test.adyen.com/dropin.js')],
      }),
      { value: 'Drop-in', source: 'dropin-pattern' },
    ],
    [
      'the Drop-in DOM',
      makeScanPayload({ page: makeCheckoutPage({ hasDropinDOM: true }) }),
      { value: 'Drop-in', source: 'dropin-dom' },
    ],
    [
      'inferred configuration',
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            inferred: { 'adyen-request': { locale: 'nl-NL' } },
          },
        }),
      }),
      { value: 'Components', source: 'checkout-config' },
    ],
    ['no signal', makeScanPayload(), { value: 'Unknown', source: 'unknown' }],
    [
      'a merchant script that only mentions dropin',
      makeScanPayload({
        page: makeCheckoutPage({ scripts: [{ src: 'https://shop.example/js/dropin-menu.js' }] }),
      }),
      { value: 'Unknown', source: 'unknown' },
    ],
  ])('derives flavor from %s', (_label, payload, expected) => {
    expect(readImplementationAttributes(payload).flavor).toEqual(expected);
  });

  it('marks SDK-loaded pages with no checkout activity as unknown flavor', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/6.0.0/adyen.js' },
        ],
      }),
    });

    expect(readImplementationAttributes(payload)).toMatchObject({
      checkoutActivity: false,
      flavor: { value: 'Unknown', source: 'sdk-loaded-no-checkout' },
      importMethod: 'Adyen',
    });
  });

  it.each([
    [
      'an Adyen iframe',
      makeScanPayload({ page: makeCheckoutPage({ iframes: [{ name: 'adyen-card' }] }) }),
    ],
    [
      'an Adyen API request',
      makeScanPayload({
        capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/paymentMethods')],
      }),
    ],
    ['analytics', makeScanPayload({ analytics: makeAnalytics() })],
  ])('detects checkout activity from %s', (_label, payload) => {
    expect(readImplementationAttributes(payload).checkoutActivity).toBe(true);
  });

  it('classifies the import method from visible script hosts', () => {
    const cdn = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'not a URL' },
          { src: 'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.0.0/adyen.js' },
        ],
      }),
    });
    const npm = makeScanPayload({
      page: makeCheckoutPage({ scripts: [{ src: 'https://merchant.example/main.js' }] }),
    });

    expect(readImplementationAttributes(cdn).importMethod).toBe('CDN');
    expect(readImplementationAttributes(npm).importMethod).toBe('Unknown');
  });
});

describe('region from an unrecognised live environment option', () => {
  it('leaves the region to other signals when the option names no known region', () => {
    const capturedConfig = makeCapturedConfig({ environment: 'live-xx' });
    const { region } = readImplementationAttributes(
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { captured: capturedConfig },
        }),
      })
    );

    expect(region).toMatchObject({ value: 'unknown', source: 'unknown' });
  });
});
