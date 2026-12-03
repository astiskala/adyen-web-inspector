import { describe, expect, it } from 'vitest';
import {
  environmentOption,
  isAdyenCheckoutResource,
  isSecuredFieldsResource,
  isCheckoutApiRequest,
  isSessionsRequest,
  readAdyenEndpoint,
  readEnvironmentOption,
  readAdyenWebRequests,
  readTranslationLocale,
  servedRegion,
  readPaymentMethodScript,
} from '../../../src/shared/adyen-endpoint';

describe('readAdyenEndpoint', () => {
  it.each([
    // [url, role, environment, namedRegion, servedRegion, environment option]
    ['https://checkoutshopper-live-us.cdn.adyen.com/x.js', 'cdn', 'live', 'US', 'US', 'live-us'],
    ['https://checkoutshopper-live.cdn.adyen.com/x.js', 'cdn', 'live', null, 'EU', 'live'],
    ['https://checkoutshopper-test.cdn.adyen.com/x.js', 'cdn', 'test', null, null, 'test'],
    [
      'https://checkoutshopper-live-in.adyen.com/v1',
      'checkoutshopper',
      'live-in',
      'IN',
      'IN',
      'live-in',
    ],
    [
      'https://checkoutshopper-live-apse.adyen.com/v1',
      'checkoutshopper',
      'live',
      'APSE',
      'APSE',
      'live-apse',
    ],
    [
      'https://checkoutanalytics-live-nea.adyen.com/v3',
      'analytics',
      'live',
      'NEA',
      'NEA',
      'live-nea',
    ],
    ['https://checkoutanalytics-test.adyen.com/v3', 'analytics', 'test', null, null, 'test'],
    ['https://checkout-test.adyen.com/v71/sessions', 'checkout-api', 'test', null, null, 'test'],
    [
      'https://checkout-live-au.adyenpayments.com/v71',
      'checkout-api',
      'live',
      'AU',
      'AU',
      'live-au',
    ],
    [
      'https://1a2b-Merchant-checkout-live.adyenpayments.com/v71',
      'checkout-api',
      'live',
      null,
      'EU',
      'live',
    ],
    [
      'https://checkout-live-in-x.adyenpayments.com/v71',
      'checkout-api',
      'live-in',
      'IN',
      'IN',
      'live-in',
    ],
    [
      'https://checkoutshopper-live-xx.adyen.com/v1',
      'checkoutshopper',
      'live',
      'unknown',
      'unknown',
      'live',
    ],
    ['https://pal-live.adyen.com/pal', 'other', 'live', null, null, 'live'],
    ['https://docs.adyen.com/', 'other', null, null, null, null],
    ['https://adyen.com/', 'other', null, null, null, null],
  ] as const)('reads %s', (url, role, environment, namedRegion, served, option) => {
    const endpoint = readAdyenEndpoint(url);

    expect(endpoint).toEqual({ role, environment, namedRegion });
    expect(endpoint === null ? undefined : servedRegion(endpoint)).toBe(served);
    expect(endpoint === null ? undefined : environmentOption(endpoint)).toBe(option);
  });

  it.each([
    'https://merchant.example/checkoutshopper-live.cdn.adyen.com.js',
    'https://adyen.com.evil.example/',
    'https://testadyen.com/',
    'not a URL',
  ])('does not read %s as an Adyen endpoint', (url) => {
    expect(readAdyenEndpoint(url)).toBeNull();
  });

  it('matches Adyen hosts case-insensitively', () => {
    expect(readAdyenEndpoint('https://CheckoutShopper-Live.ADYEN.com/x')).toMatchObject({
      role: 'checkoutshopper',
      environment: 'live',
    });
    expect(readAdyenEndpoint('https://adyenpayments.com/')).toMatchObject({ role: 'other' });
  });
});

describe('Adyen Web environment options', () => {
  it.each([
    ['test', { environment: 'test', region: null }],
    ['live', { environment: 'live', region: 'EU' }],
    ['LIVE-US', { environment: 'live', region: 'US' }],
    ['live-au', { environment: 'live', region: 'AU' }],
    ['live-apse', { environment: 'live', region: 'APSE' }],
    ['live-nea', { environment: 'live', region: 'NEA' }],
    ['live-in', { environment: 'live-in', region: 'IN' }],
  ])('reads the environment option %s', (option, expected) => {
    expect(readEnvironmentOption(option)).toEqual(expected);
  });

  // Adyen Web only lowercases the option, and sends any other name to the default live origins.
  it.each([' live-us ', 'live_au', 'live-xx', 'staging'])(
    'does not read %s, which Adyen Web does not name',
    (option) => {
      expect(readEnvironmentOption(option)).toBeNull();
    }
  );

  it('lists the requests Adyen Web makes per CSP directive, falling back to live for unknown names', () => {
    expect(readAdyenWebRequests('LIVE-US', false)).toEqual({
      'connect-src': [
        {
          url: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/v1/',
          purpose: 'checkout API',
        },
        {
          url: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/v3/bin/binLookup',
          purpose: 'card BIN lookups',
        },
        {
          url: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/services/PaymentInitiation/v1/status',
          purpose: 'payment status',
        },
        {
          url: 'https://checkoutshopper-live-us.adyen.com/checkoutshopper/utility/v1/',
          purpose: 'utility API',
        },
        {
          url: 'https://checkoutanalytics-live-us.adyen.com/checkoutanalytics/v3/analytics',
          purpose: 'checkout analytics',
        },
      ],
      'img-src': [
        {
          url: 'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/images/logos/card.svg',
          purpose: 'logos',
        },
      ],
    });
    expect(readAdyenWebRequests('test', true)['connect-src']).toContainEqual({
      url: 'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/',
      purpose: 'translations',
    });
    expect(readAdyenWebRequests('staging', false)).toEqual(readAdyenWebRequests('live', false));
  });
});

describe('Adyen Web paths', () => {
  it('recognises the secured fields page only on Adyen hosts', () => {
    expect(
      isSecuredFieldsResource(
        'https://checkoutshopper-live.adyen.com/checkoutshopper/securedfields/live_X/5.5.0/securedFields.html?type=card'
      )
    ).toBe(true);
    expect(isSecuredFieldsResource('https://merchant.example/securedfields/x.html')).toBe(false);
    expect(isSecuredFieldsResource('https://checkoutshopper-live.adyen.com/x.html')).toBe(false);
    expect(isSecuredFieldsResource('not a url')).toBe(false);
  });

  it('recognises Adyen-hosted SDK resources only on Adyen hosts', () => {
    expect(
      isAdyenCheckoutResource(
        'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
      )
    ).toBe(true);
    expect(
      isAdyenCheckoutResource('https://checkoutshopper-live.adyen.com/sdk/6.1.0/adyen.js')
    ).toBe(true);
    expect(
      isAdyenCheckoutResource('https://merchant.example/checkoutshopper/sdk/6.31.0/adyen.js')
    ).toBe(false);
    expect(isAdyenCheckoutResource('https://checkoutanalytics-live.adyen.com/v3/setup')).toBe(
      false
    );
  });

  it.each([
    'https://checkoutshopper-live.adyen.com/checkoutshopper/assets/js/datacollection/datacollection.js',
    'https://checkoutshopper-live.adyen.com/checkoutshopper/v1/sessions/CS1/setup',
    'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/images/logos/visa.svg',
    'https://checkoutshopper-live.adyen.com/checkoutshopper/assets/js/x.js?next=/checkoutshopper/sdk/',
    'not a URL',
  ])('does not treat the auxiliary Adyen resource %s as the SDK', (url) => {
    expect(isAdyenCheckoutResource(url)).toBe(false);
  });

  it('recognises Sessions API paths on Adyen hosts only', () => {
    const setup = 'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/CS1/setup';
    expect(isSessionsRequest(setup)).toBe(true);
    expect(isCheckoutApiRequest(setup)).toBe(true);
    expect(isSessionsRequest('https://checkout-test.adyen.com/v71/sessions?x=1')).toBe(true);
    // Login and other session APIs share the path on other hosts.
    expect(isSessionsRequest('https://auth.example-idp.com/v1/sessions')).toBe(false);
    expect(isCheckoutApiRequest('https://merchant.example/api/v71/sessions')).toBe(false);
    expect(isSessionsRequest('https://checkout-test.adyen.com/v1/sessionstore')).toBe(false);
    expect(isSessionsRequest('not a URL')).toBe(false);
  });

  it('recognises payment methods and payment details paths on any host', () => {
    expect(isCheckoutApiRequest('https://merchant.example/api/v71/paymentMethods')).toBe(true);
    expect(isCheckoutApiRequest('https://checkout-test.adyen.com/v71/paymentMethods')).toBe(true);
    expect(isCheckoutApiRequest('https://checkout-test.adyen.com/v71/payments/details')).toBe(true);
    expect(isCheckoutApiRequest('https://checkout-test.adyen.com/v71/payments')).toBe(false);
  });

  it('reads translation locales from translation file paths', () => {
    expect(readTranslationLocale('/checkoutshopper/sdk/6.0.0/translations/nl-NL.json')).toBe(
      'nl-NL'
    );
    expect(readTranslationLocale('/translations/.json')).toBeNull();
    expect(readTranslationLocale('/translations/nl-NL.json?v=1')).toBeNull();
  });
});

describe('readPaymentMethodScript', () => {
  it.each([
    ['https://pay.google.com/gp/p/js/pay.js', 'Google Pay'],
    ['https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js', 'Apple Pay'],
    ['https://www.paypal.com/sdk/js?client-id=abc&components=buttons', 'PayPal'],
    ['https://x.klarnacdn.net/kp/lib/v1/api.js', 'Klarna'],
    ['https://static-na.payments-amazon.com/checkout.js', 'Amazon Pay'],
    ['https://sandbox.kit.cash.app/v1/pay.js', 'Cash App Pay'],
    [
      'https://assets.secure.checkout.visa.com/checkout-widget/resources/js/src-i-adapter/visa-sdk.js?v2',
      'Click to Pay',
    ],
    ['https://src.mastercard.com/sdk/srcsdk.mastercard.js', 'Click to Pay'],
    [
      'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/js/adyenpasskey/1.2.0/adyen-passkey.js',
      'Pix Pay by Bank',
    ],
  ])('reads %s as a script Adyen Web loads for %s', (url, paymentMethod) => {
    expect(readPaymentMethodScript(url)).toBe(paymentMethod);
  });

  it.each([
    'https://pay.google.com/gp/p/js/pay.js.evil',
    'https://www.paypal.com/sdk/js/other',
    'https://merchant.example/checkoutshopper/js/adyenpasskey/adyen-passkey.js',
    'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js',
    'not a url',
  ])('does not read %s as a payment method script', (url) => {
    expect(readPaymentMethodScript(url)).toBeNull();
  });
});
