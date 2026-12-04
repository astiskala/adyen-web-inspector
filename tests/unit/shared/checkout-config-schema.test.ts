import { describe, expect, it } from 'vitest';
import {
  applyCapturedOptions,
  CALLBACK_SOURCE_LIMIT,
  mergeCheckoutConfigs,
  readCheckoutOptions,
} from '../../../src/shared/checkout-config-schema';

function submitHandler(_data: unknown): void {
  // intentionally empty — only the function source text matters
}

function beforeSubmitHandler(data: unknown): unknown {
  return data;
}

const longOnSubmitHandler = Object.assign((): void => {}, {
  toString: (): string => 'x'.repeat(CALLBACK_SOURCE_LIMIT * 2),
});

describe('readCheckoutOptions', () => {
  it('reads hasHolderName from Card or Drop-in component options, never checkout-level options', () => {
    const dropin = { paymentMethodsConfiguration: { card: { hasHolderName: false } } };
    expect(readCheckoutOptions({ hasHolderName: true }, 'component')).toEqual({
      hasHolderName: true,
    });
    expect(readCheckoutOptions(dropin, 'component')).toEqual({ hasHolderName: false });
    expect(readCheckoutOptions({ hasHolderName: true, ...dropin }, 'component')).toEqual({
      hasHolderName: true,
    });
    expect(readCheckoutOptions({ hasHolderName: true, ...dropin }, 'checkout')).not.toHaveProperty(
      'hasHolderName'
    );
    expect(
      readCheckoutOptions({ paymentMethodsConfiguration: { card: null } }, 'component')
    ).toEqual({});
    expect(readCheckoutOptions({ hasHolderName: 'yes' }, 'component')).toEqual({});
  });

  it('reads the Apple Pay domain and merchant validation from Apple Pay or Drop-in component options only', () => {
    const applepay = { domainName: 'shop.example.com', onValidateMerchant: submitHandler };
    const observed = { applePayDomainName: 'shop.example.com', applePayValidatesMerchant: true };
    expect(readCheckoutOptions(applepay, 'component')).toEqual(observed);
    expect(readCheckoutOptions({ paymentMethodsConfiguration: { applepay } }, 'component')).toEqual(
      observed
    );
    expect(readCheckoutOptions(applepay, 'checkout')).toEqual({});
    expect(
      readCheckoutOptions(
        {
          domainName: 42,
          onValidateMerchant: 'server',
          paymentMethodsConfiguration: { applepay: null },
        },
        'component'
      )
    ).toEqual({});
  });

  it('returns null for values that are not options objects', () => {
    expect(readCheckoutOptions(null, 'checkout')).toBeNull();
    expect(readCheckoutOptions('options', 'checkout')).toBeNull();
    expect(readCheckoutOptions([{ clientKey: 'test_K' }], 'checkout')).toBeNull();
    expect(readCheckoutOptions({}, 'checkout')).toEqual({});
  });

  it('copies string options and ignores non-string values', () => {
    expect(
      readCheckoutOptions(
        { clientKey: 'test_KEY123', environment: 'test', locale: 'en-US', countryCode: 'NL' },
        'checkout'
      )
    ).toEqual({
      clientKey: 'test_KEY123',
      environment: 'test',
      locale: 'en-US',
      countryCode: 'NL',
    });
    expect(readCheckoutOptions({ clientKey: 123, environment: null }, 'checkout')).toEqual({});
  });

  it('records risk and analytics settings only when enabled is explicit', () => {
    expect(readCheckoutOptions({ risk: { enabled: false } }, 'checkout')).toEqual({
      riskEnabled: false,
    });
    expect(readCheckoutOptions({ analytics: { enabled: true } }, 'checkout')).toEqual({
      analyticsEnabled: true,
    });
    expect(readCheckoutOptions({ risk: {}, analytics: {} }, 'checkout')).toEqual({});
    expect(readCheckoutOptions({ risk: null, analytics: null }, 'checkout')).toEqual({});
  });

  it('reads risk only from AdyenCheckout risk.enabled, the one setting Adyen Web reads', () => {
    expect(readCheckoutOptions({ riskEnabled: false }, 'checkout')).toEqual({});
    expect(readCheckoutOptions({ risk: { enabled: false } }, 'component')).toEqual({});
  });

  it('reads analytics only from AdyenCheckout, because components ignore the option', () => {
    expect(readCheckoutOptions({ analytics: { enabled: false } }, 'component')).toEqual({});
  });

  it('flags session and installment objects by presence', () => {
    expect(
      readCheckoutOptions({ session: { id: 's1' }, installmentOptions: {} }, 'checkout')
    ).toEqual({ hasSession: true, installmentOptions: true });
    expect(readCheckoutOptions({ session: 'id', installmentOptions: null }, 'checkout')).toEqual(
      {}
    );
  });

  it('does not flag supported Card-level installmentOptions as a global deprecation', () => {
    expect(readCheckoutOptions({ installmentOptions: {} }, 'component')).toEqual({
      stateDataOptions: { installments: false },
    });
  });

  it('copies boolean options only when they are booleans', () => {
    expect(
      readCheckoutOptions(
        { redirectFromTopWhenInIframe: true, setStatusAutomatically: 'yes' },
        'checkout'
      )
    ).toEqual({ redirectFromTopWhenInIframe: true });
  });

  it('reads showPayButton only from AdyenCheckout options, where it applies to every component', () => {
    expect(readCheckoutOptions({ showPayButton: false }, 'checkout')).toEqual({
      showPayButton: false,
    });
    expect(readCheckoutOptions({ showPayButton: false }, 'component')).toEqual({});
    expect(readCheckoutOptions({ showPayButton: 'no' }, 'checkout')).toEqual({});
  });

  it('lists the payment methods whose paymentMethodsConfiguration hides the pay button', () => {
    expect(
      readCheckoutOptions(
        {
          paymentMethodsConfiguration: {
            paypal: { showPayButton: false },
            klarna_account: { showPayButton: false },
            card: { showPayButton: true },
            ideal: { showImage: false },
            scheme: null,
          },
        },
        'component'
      )
    ).toEqual({ hiddenPayButtonMethods: ['paypal', 'klarna_account'] });
    expect(
      readCheckoutOptions(
        { paymentMethodsConfiguration: { paypal: { showPayButton: false } } },
        'checkout'
      )
    ).toEqual({ paymentMethodsConfigurationOnCheckout: true });
    expect(readCheckoutOptions({ paymentMethodsConfiguration: { card: {} } }, 'component')).toEqual(
      {}
    );
    expect(readCheckoutOptions({ paymentMethodsConfiguration: 'none' }, 'checkout')).toEqual({});
  });

  it('reads offered payment method types from AdyenCheckout paymentMethodsResponse only', () => {
    const paymentMethodsResponse = {
      paymentMethods: [
        { type: 'scheme' },
        { type: 'paypal' },
        { type: 'paypal' },
        { type: '' },
        null,
      ],
    };
    expect(readCheckoutOptions({ paymentMethodsResponse }, 'checkout')).toEqual({
      offeredPaymentMethods: ['scheme', 'paypal'],
    });
    expect(readCheckoutOptions({ paymentMethodsResponse }, 'component')).toEqual({});
    expect(
      readCheckoutOptions({ paymentMethodsResponse: { paymentMethods: [] } }, 'checkout')
    ).toEqual({});
    expect(readCheckoutOptions({ paymentMethodsResponse: [] }, 'checkout')).toEqual({});
    expect(readCheckoutOptions({ paymentMethodsResponse: {} }, 'checkout')).toEqual({});
  });

  it('records callback placement and callback source', () => {
    const config = readCheckoutOptions(
      {
        onSubmit: submitHandler,
        beforeSubmit: beforeSubmitHandler,
        onPaymentCompleted: (): void => {},
        onValid: (): void => {},
        onError: true,
      },
      'component'
    );

    expect(config).toMatchObject({
      onSubmit: 'component',
      beforeSubmit: 'component',
      onPaymentCompleted: 'component',
      onValid: 'component',
    });
    expect(config?.onError).toBeUndefined();
    expect(config?.onSubmitSources).toEqual([expect.stringContaining('submitHandler')]);
    expect(config?.beforeSubmitSources).toEqual([expect.stringContaining('return data')]);
  });

  it('captures conditional payment field settings without retaining the underlying data', () => {
    expect(
      readCheckoutOptions(
        {
          order: { orderData: 'test-order', pspReference: 'test-reference' },
          enableStoreDetails: true,
          configuration: { socialSecurityNumberMode: 'show' },
          installmentOptions: { card: { values: [1, 3] } },
          paymentMethodsConfiguration: {
            applepay: {
              requiredBillingContactFields: ['postalAddress'],
              requiredShippingContactFields: ['email'],
            },
            card: { installmentOptions: { visa: { plans: ['regular', 'bonus'] } } },
            ratepay: {
              visibility: {
                billingAddress: 'hidden',
                deliveryAddress: 'editable',
                bankAccount: 'editable',
                companyDetails: 'hidden',
                personalDetails: 'editable',
              },
              data: { personalDetails: { firstName: 'Not retained' } },
            },
            pix: { personalDetailsRequired: false },
            ignored: null,
          },
        },
        'component'
      )
    ).toEqual({
      hasPaymentOrder: true,
      stateDataOptions: {
        enableStoreDetails: true,
        installments: true,
        socialSecurityNumber: true,
      },
      stateDataOptionsByMethod: {
        applepay: { billingAddressRequired: true, shippingAddressRequired: false },
        card: { installments: true },
        ratepay: {
          invoiceBillingAddress: false,
          invoiceDeliveryAddress: true,
          bankAccount: true,
          company: false,
          personalDetails: true,
        },
        pix: { personalDetailsRequired: false },
      },
    });
  });

  it('does not assume ineligible installments or an incomplete partial-payment order', () => {
    expect(
      readCheckoutOptions(
        {
          order: { orderData: 'test-order' },
          installmentOptions: { card: null, visa: { plans: ['regular'], values: ['3', 1] } },
        },
        'component'
      )
    ).toEqual({ stateDataOptions: { installments: false } });
    expect(readCheckoutOptions({ order: { pspReference: 'test-reference' } }, 'checkout')).toEqual(
      {}
    );
    expect(readCheckoutOptions({ enableStoreDetails: true }, 'checkout')).toEqual({});
  });

  it('truncates callback source to the shared limit', () => {
    const config = readCheckoutOptions({ onSubmit: longOnSubmitHandler }, 'checkout');
    expect(config?.onSubmitSources?.[0]).toHaveLength(CALLBACK_SOURCE_LIMIT);
  });

  it.each([{ risk: {}, analytics: {} }, { risk: null }, { analytics: {}, session: { id: 's1' } }])(
    'maps %j identically for checkout and component placements',
    (options) => {
      const checkout = readCheckoutOptions(options, 'checkout');
      const component = readCheckoutOptions(options, 'component');
      expect(component).toEqual(checkout);
    }
  );
});

describe('mergeCheckoutConfigs', () => {
  it('keeps earlier values and fills gaps from later configs', () => {
    expect(
      mergeCheckoutConfigs([
        { clientKey: 'base_KEY', environment: 'test' },
        { clientKey: 'extra_KEY', locale: 'en-US' },
        { locale: 'nl-NL', countryCode: 'NL' },
      ])
    ).toEqual({ clientKey: 'base_KEY', environment: 'test', locale: 'en-US', countryCode: 'NL' });
  });

  it('returns null when there is nothing to merge', () => {
    expect(mergeCheckoutConfigs([])).toBeNull();
  });
});

describe('applyCapturedOptions', () => {
  it('lets newer captures win except for callbacks already on AdyenCheckout', () => {
    const current = { clientKey: 'test_OLD', onSubmit: 'checkout', onError: 'component' } as const;

    expect(
      applyCapturedOptions(current, {
        clientKey: 'test_NEW',
        onSubmit: 'component',
        onError: 'component',
        onPaymentCompleted: 'component',
      })
    ).toEqual({
      clientKey: 'test_NEW',
      onSubmit: 'checkout',
      onError: 'component',
      onPaymentCompleted: 'component',
    });
    expect(applyCapturedOptions(null, { locale: 'en-US' })).toEqual({ locale: 'en-US' });
  });

  it('keeps every distinct callback source, earlier captures first', () => {
    const checkout = { onSubmit: 'checkout', onSubmitSources: ['checkoutSubmit'] } as const;

    expect(
      applyCapturedOptions(checkout, {
        onSubmit: 'component',
        onSubmitSources: ['cardSubmit', 'checkoutSubmit'],
        beforeSubmitSources: ['guard'],
      })
    ).toEqual({
      onSubmit: 'checkout',
      onSubmitSources: ['checkoutSubmit', 'cardSubmit'],
      beforeSubmitSources: ['guard'],
    });
    expect(applyCapturedOptions(checkout, { locale: 'nl-NL' })).toEqual({
      ...checkout,
      locale: 'nl-NL',
    });
  });
});

function hiddenSourceHandler(_data: unknown): void {
  // intentionally empty — its source is hidden below
}

function hideSource(): never {
  throw new Error('source hidden');
}

describe('readCheckoutOptions callback source', () => {
  it('registers a callback whose source cannot be read, without its source', () => {
    Object.defineProperty(hiddenSourceHandler, 'toString', { value: hideSource });

    const config = readCheckoutOptions({ onSubmit: hiddenSourceHandler }, 'checkout');

    expect(config).toMatchObject({ onSubmit: 'checkout' });
    expect(config).not.toHaveProperty('onSubmitSources');
  });
});

describe('custom translation capture', () => {
  it('captures only locale keys from AdyenCheckout translations', () => {
    expect(
      readCheckoutOptions(
        { translations: { en_GB: { pay: 'Private text' }, 'fr-CH': {} } },
        'checkout'
      )
    ).toEqual({ customTranslationLocales: ['en_GB', 'fr-CH'] });
    expect(readCheckoutOptions({ translations: {} }, 'checkout')).toEqual({
      customTranslationLocales: [],
    });
    expect(readCheckoutOptions({ translations: { en_GB: {} } }, 'component')).toEqual({});
    expect(readCheckoutOptions({ translations: null }, 'checkout')).toEqual({});
    expect(readCheckoutOptions({ translations: [] }, 'checkout')).toEqual({});
  });
});
