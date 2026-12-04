import { describe, expect, it } from 'vitest';
import {
  EMPTY_CHECKOUT_CAPTURE,
  readCheckoutCapture,
  readRequestInference,
  recordAnalytics,
  recordCheckoutInit,
  recordCheckoutOptions,
  recordInference,
  recordLegacyCheckoutApi,
  recordThrownError,
  recordWalletComponent,
} from '../../../src/shared/checkout-capture';

const BASE = 'https://merchant.example/checkout';

it('records actual wallet component attempts once and normalizes SDK names and aliases', () => {
  const apple = recordWalletComponent(EMPTY_CHECKOUT_CAPTURE, 'ApplePay');
  const both = recordWalletComponent(apple, 'paywithgoogle');
  expect(both.walletComponents).toEqual(['applepay', 'googlepay']);
  for (const component of ['applepay', 'GooglePay', 'googlepay', 'Card', undefined]) {
    expect(recordWalletComponent(both, component)).toBe(both);
  }
  expect(readCheckoutCapture(both).walletComponents).toEqual(['applepay', 'googlepay']);
  expect(readCheckoutCapture({ walletComponents: ['other'] }).walletComponents).toBeUndefined();
});

it('records each Adyen Web error once, cut to 300 characters, and no other thrown value', () => {
  const implementation = { name: 'IMPLEMENTATION_ERROR', message: 'm'.repeat(400) };
  const first = recordThrownError(EMPTY_CHECKOUT_CAPTURE, implementation);
  expect(first.thrownErrors).toEqual([{ name: 'IMPLEMENTATION_ERROR', message: 'm'.repeat(300) }]);
  const thrown = [
    implementation,
    new Error('the page’s own error'),
    { name: 'CANCEL', message: 'cancelled' },
    { name: 'NETWORK_ERROR', message: 404 },
    'NETWORK_ERROR',
    null,
  ];
  for (const value of thrown) expect(recordThrownError(first, value)).toBe(first);

  let full = first;
  for (let index = 0; index < 30; index += 1) {
    full = recordThrownError(full, { name: 'ERROR', message: `error ${index}` });
  }
  expect(full.thrownErrors).toHaveLength(20);
  expect(readCheckoutCapture(structuredClone(full)).thrownErrors).toEqual(full.thrownErrors);
  expect(
    readCheckoutCapture({ thrownErrors: [{ name: 'TypeError', message: 'x' }] }).thrownErrors
  ).toBeUndefined();
  expect(readCheckoutCapture({ thrownErrors: 'overwritten' }).thrownErrors).toBeUndefined();
});

describe('recordCheckoutOptions', () => {
  it('records AdyenCheckout options as a complete capture', () => {
    const capture = recordCheckoutOptions(
      EMPTY_CHECKOUT_CAPTURE,
      { clientKey: 'test_K', onSubmit: () => {} },
      'checkout'
    );

    expect(capture.captured).toEqual({
      options: { clientKey: 'test_K', onSubmit: 'checkout', onSubmitSources: ['() => {}'] },
      complete: true,
    });
  });

  it('records empty AdyenCheckout options, because they still prove absence', () => {
    expect(recordCheckoutOptions(EMPTY_CHECKOUT_CAPTURE, {}, 'checkout').captured).toEqual({
      options: {},
      complete: true,
    });
  });

  it('keeps component options partial and lets them fill in, without moving checkout callbacks', () => {
    const checkout = recordCheckoutOptions(
      EMPTY_CHECKOUT_CAPTURE,
      { onSubmit: () => {} },
      'checkout'
    );
    const withCard = recordCheckoutOptions(
      checkout,
      { locale: 'nl-NL', onSubmit: (state: unknown) => state },
      'component'
    );
    const componentOnly = recordCheckoutOptions(
      EMPTY_CHECKOUT_CAPTURE,
      { locale: 'nl-NL' },
      'component'
    );

    expect(withCard.captured).toEqual({
      options: {
        locale: 'nl-NL',
        onSubmit: 'checkout',
        onSubmitSources: ['() => {}', '(state) => state'],
      },
      complete: true,
    });
    expect(componentOnly.captured).toEqual({ options: { locale: 'nl-NL' }, complete: false });
  });

  it('returns the same record for calls without options', () => {
    expect(recordCheckoutOptions(EMPTY_CHECKOUT_CAPTURE, 'card', 'checkout')).toBe(
      EMPTY_CHECKOUT_CAPTURE
    );
    expect(recordCheckoutOptions(EMPTY_CHECKOUT_CAPTURE, {}, 'component')).toBe(
      EMPTY_CHECKOUT_CAPTURE
    );
    expect(recordCheckoutOptions(EMPTY_CHECKOUT_CAPTURE, [], 'checkout')).toBe(
      EMPTY_CHECKOUT_CAPTURE
    );
  });
});

describe('recordInference and recordCheckoutInit', () => {
  it('keeps each signal apart, newer values winning within a signal', () => {
    const first = recordInference(EMPTY_CHECKOUT_CAPTURE, 'adyen-request', {
      environment: 'test',
      locale: 'en-US',
    });
    const second = recordInference(first, 'adyen-request', { locale: 'nl-NL' });
    const withJson = recordInference(second, 'page-json', { countryCode: 'NL' });

    expect(withJson.inferred).toEqual({
      'adyen-request': { environment: 'test', locale: 'nl-NL' },
      'page-json': { countryCode: 'NL' },
    });
    expect(recordInference(withJson, 'page-json', {})).toBe(withJson);
    expect(recordInference(withJson, 'page-json', null)).toBe(withJson);
  });

  it('counts AdyenCheckout initialisations', () => {
    expect(recordCheckoutInit(recordCheckoutInit(EMPTY_CHECKOUT_CAPTURE)).initCount).toBe(2);
  });
});

describe('recordAnalytics', () => {
  it('records an analytics body on the capture record, and returns the same record otherwise', () => {
    const capture = recordAnalytics(EMPTY_CHECKOUT_CAPTURE, { flavor: 'dropin' });

    expect(capture.analytics.sdk).toEqual({ flavor: 'dropin' });
    expect(recordAnalytics(capture, { flavor: 'dropin' })).toBe(capture);
  });
});

describe('readRequestInference', () => {
  it('reads the environment, option parameters, and translation locale of an Adyen request', () => {
    expect(
      readRequestInference(
        'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.30.0/translations/fr-FR.json?clientKey=live_K&countryCode=FR',
        BASE
      )
    ).toEqual({ environment: 'live-us', clientKey: 'live_K', countryCode: 'FR', locale: 'fr-FR' });
    expect(
      readRequestInference('https://checkoutshopper-test.adyen.com/v1/setup?locale=nl-NL', BASE)
    ).toEqual({ environment: 'test', locale: 'nl-NL' });
  });

  it('ignores requests to other hosts and unparsable URLs', () => {
    expect(readRequestInference('/api/config?clientKey=test_K', BASE)).toBeNull();
    expect(readRequestInference('https://[bad', BASE)).toBeNull();
  });
});

describe('readCheckoutCapture', () => {
  it('reads only a true fingerprint sighting flag', () => {
    expect(readCheckoutCapture({ deviceFingerprintObserved: true }).deviceFingerprintObserved).toBe(
      true
    );
    expect(
      readCheckoutCapture({ deviceFingerprintObserved: 'true' }).deviceFingerprintObserved
    ).toBeUndefined();
  });
  it('records and reads only a true legacy checkout API flag', () => {
    const capture = recordLegacyCheckoutApi(EMPTY_CHECKOUT_CAPTURE);
    expect(readCheckoutCapture(capture)).toEqual({
      ...EMPTY_CHECKOUT_CAPTURE,
      legacyCheckoutApi: true,
    });
    expect(readCheckoutCapture({ legacyCheckoutApi: 'true' })).toEqual(EMPTY_CHECKOUT_CAPTURE);
  });

  it('reads a well-formed record', () => {
    const record = {
      captured: { options: { clientKey: 'test_K' }, complete: true },
      inferred: { 'adyen-request': { locale: 'nl-NL' } },
      initCount: 3,
      analytics: {
        sdk: { flavor: 'dropin' },
        rendered: [{ type: 'paypal', showPayButton: false }],
        paymentMethods: ['paypal'],
      },
    };
    expect(readCheckoutCapture(record)).toEqual(record);
  });

  it('reads anything a page script left behind as an empty or partial record', () => {
    expect(readCheckoutCapture(undefined)).toEqual(EMPTY_CHECKOUT_CAPTURE);
    expect(readCheckoutCapture({ captured: 'x', inferred: [], initCount: -1 })).toEqual(
      EMPTY_CHECKOUT_CAPTURE
    );
    expect(readCheckoutCapture({ captured: { options: {} } })).toEqual({
      ...EMPTY_CHECKOUT_CAPTURE,
      captured: { options: {}, complete: false },
    });
  });
});

describe('readRequestInference without an environment', () => {
  it('reads option parameters from Adyen hosts that name no environment', () => {
    expect(readRequestInference('https://docs.adyen.com/x?clientKey=test_K', BASE)).toEqual({
      clientKey: 'test_K',
    });
  });
});
