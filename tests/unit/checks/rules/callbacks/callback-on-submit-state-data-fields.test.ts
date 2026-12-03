import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeAnalytics,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import type { CheckoutConfig } from '../../../../../src/shared/types';
import { requireCheck } from '../../requireCheck';

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

describe('callback-on-submit-state-data-fields', () => {
  const stateDataFields = requireCheck(ALL_CHECKS, 'callback-on-submit-state-data-fields');

  const runWith = (onSubmitSource: string | undefined): ReturnType<typeof stateDataFields.run> =>
    stateDataFields.run(
      makeAdyenPayload(
        {},
        onSubmitSource === undefined ? {} : { onSubmitSources: [onSubmitSource] }
      )
    );

  function checkMethods(
    paymentMethods: string[],
    config: CheckoutConfig = {},
    source = '(state) => post(state.data.paymentMethod)'
  ): ReturnType<typeof stateDataFields.run> {
    return stateDataFields.run(
      makeAdyenPayload(
        {},
        { ...config, onSubmitSources: [source] },
        { analytics: makeAnalytics({}, { paymentMethods }) }
      )
    );
  }

  it.each(['(state) => post(state.data)', '(state) => post({ ...state.data, amount })'])(
    'skips the check for whole forwarding: %s',
    (source) => {
      expect(runWith(source).severity).toBe('skip');
    }
  );

  it('passes when all expected fields are read', () => {
    const result = runWith(
      '(state) => { const { paymentMethod, browserInfo, origin, riskData } = state.data; post({ paymentMethod, browserInfo, origin, riskData }); }'
    );
    expect(result.severity).toBe('pass');
  });

  it('warns when selected fields drop browserInfo, origin, or riskData', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          '(state) => post({ paymentMethod: state.data.paymentMethod, browserInfo: state.data.browserInfo })',
        ],
      },
      { analytics: makeAnalytics({ flavor: 'dropin' }) }
    );
    const result = stateDataFields.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain(
      'reads state.data.browserInfo, state.data.paymentMethod but not state.data.origin and state.data.riskData.'
    );
    expect(result.docsUrl).toContain('integration=Drop-in#make-a-payment');
    expect(result.remediation).toContain('Forward the full state.data to your server.');
    expect(result.remediation).toContain('including checkoutAttemptId and sdkData when present');
    expect(result.remediation).toContain('when your server builds /payments, not in the browser');
  });

  it('requests manual review when dropped fields are found in truncated source', () => {
    const result = runWith(
      `(state) => { post({ paymentMethod: state.data.paymentMethod }); ${'x'.repeat(1200)}`
    );
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('reached the capture limit');
    expect(result.docsUrl).toContain('integration=Components#make-a-payment');
  });

  it('reports uncertainty when forwarding cannot be classified', () => {
    expect(runWith('(state) => post(state)').severity).toBe('info');
  });

  it('does not infer omissions from truncated source, even if forwarding is unknown', () => {
    expect(runWith('x'.repeat(1200)).severity).toBe('notice');
  });

  it('expects fields for methods offered in paymentMethodsResponse', () => {
    const result = checkMethods([], { offeredPaymentMethods: ['paywithgoogle'] });
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('state.data.browserInfo and state.data.origin');
  });

  it.each<{ methods: string[]; config?: CheckoutConfig; missing: string[] }>([
    { methods: ['dropin', 'paypal'], missing: [] },
    { methods: ['ideal', 'eps', 'klarna', 'bcmc_mobile'], missing: [] },
    {
      methods: ['amazonpay', 'onlinebanking_IN', 'wallet_IN', 'paybybank_AIS_DD', 'redirect'],
      missing: ['browserInfo'],
    },
    { methods: ['bcmc', 'customcard', 'clicktopay'], missing: ['browserInfo', 'origin'] },
    { methods: ['applepay', 'paywithgoogle'], missing: ['browserInfo', 'origin'] },
    {
      methods: ['paywithgoogle'],
      config: { stateDataOptions: { billingAddressRequired: true, shippingAddressRequired: true } },
      missing: ['browserInfo', 'origin', 'billingAddress', 'deliveryAddress'],
    },
    {
      methods: ['applepay'],
      config: { stateDataOptions: { billingAddressRequired: true, shippingAddressRequired: true } },
      missing: ['billingAddress', 'deliveryAddress'],
    },
    {
      methods: ['scheme'],
      config: {
        riskEnabled: true,
        hasPaymentOrder: true,
        stateDataOptionsByMethod: {
          card: {
            billingAddressRequired: true,
            installments: true,
            enableStoreDetails: true,
            socialSecurityNumber: true,
          },
        },
      },
      missing: [
        'browserInfo',
        'origin',
        'billingAddress',
        'installments',
        'storePaymentMethod',
        'socialSecurityNumber',
        'riskData',
        'order',
      ],
    },
    {
      methods: ['boletobancario_itau'],
      missing: ['billingAddress', 'shopperName', 'socialSecurityNumber', 'shopperEmail'],
    },
    {
      methods: ['boletobancario'],
      config: {
        stateDataOptions: {
          billingAddressRequired: false,
          personalDetailsRequired: false,
          showEmailAddress: false,
        },
      },
      missing: [],
    },
    { methods: ['pix'], missing: [] },
    {
      methods: ['pix'],
      config: { stateDataOptions: { personalDetailsRequired: true } },
      missing: ['shopperName', 'socialSecurityNumber'],
    },
    {
      methods: [
        'doku_indomaret',
        'econtext_online',
        'payto',
        'dragonpay_ebanking',
        'directdebit_GB',
        'bankTransfer_NL',
      ],
      missing: ['shopperName', 'shopperEmail', 'telephoneNumber'],
    },
    {
      methods: ['econtext_atm'],
      config: { stateDataOptions: { personalDetailsRequired: false } },
      missing: [],
    },
    {
      methods: ['afterpay_b2b', 'ratepay_directdebit'],
      missing: [
        'billingAddress',
        'deliveryAddress',
        'shopperName',
        'bankAccount',
        'company',
        'shopperEmail',
        'telephoneNumber',
        'dateOfBirth',
      ],
    },
    {
      methods: ['atome'],
      config: { stateDataOptions: { invoiceBillingAddress: false, personalDetails: false } },
      missing: [],
    },
    {
      methods: ['ratepay'],
      config: {
        stateDataOptions: {
          invoiceBillingAddress: false,
          personalDetails: false,
          bankAccount: true,
          company: true,
        },
      },
      missing: ['deliveryAddress', 'bankAccount', 'company'],
    },
    {
      methods: ['cashapp'],
      config: { stateDataOptions: { storePaymentMethod: true } },
      missing: ['storePaymentMethod'],
    },
    {
      methods: ['ach'],
      config: { stateDataOptions: { enableStoreDetails: true } },
      missing: ['storePaymentMethod'],
    },
    {
      methods: ['giftcard', 'scheme'],
      config: { riskEnabled: false },
      missing: ['browserInfo', 'origin'],
    },
    {
      methods: ['dropin'],
      config: { riskEnabled: false, hasPaymentOrder: true },
      missing: ['browserInfo', 'origin'],
    },
  ])('checks expected fields for $methods with $config', ({ methods, config, missing }) => {
    const result = checkMethods(methods, config);
    if (missing.length === 0) {
      expect(result.severity).toBe('pass');
      return;
    }
    expect(result.severity).toBe('warn');
    const dropped = result.detail?.split(' but not ')[1]?.split('. Adyen Web')[0] ?? '';
    expect(
      dropped
        .matchAll(/state\.data\.(\w+)/g)
        .map((match) => match[1])
        .toArray()
    ).toEqual(missing);
  });

  it('expects paymentMethod when the callback only reads another field', () => {
    expect(checkMethods(['paypal'], {}, 'state => post(state.data.riskData)').detail).toContain(
      'but not state.data.paymentMethod.'
    );
  });

  it('uses rendered and DOM evidence even when analytics did not list an offered method', () => {
    const captured = makeCapturedConfig({
      onSubmitSources: ['state => post(state.data.paymentMethod)'],
    });
    const card = makeCheckoutPage({
      hasCardDOM: true,
      observedConfig: { captured },
    });
    const iframePayload = makeScanPayload({
      page: { ...card, iframes: [{ name: 'dfIframe', src: 'about:blank' }] },
      analytics: makeAnalytics({}, { rendered: [{ type: 'redirect', showPayButton: true }] }),
    });
    expect(stateDataFields.run(iframePayload).detail).toContain(
      'state.data.origin, and state.data.riskData'
    );
    const requestPayload = makeScanPayload({
      page: card,
      analytics: makeAnalytics({}, { rendered: [{ type: 'customcard', showPayButton: true }] }),
      capturedRequests: [
        makeRequest('https://checkoutshopper-test.adyenpayments.com/dfp/dfp.1.html'),
      ],
    });
    expect(stateDataFields.run(requestPayload).detail).toContain('state.data.riskData');
  });

  it('skips when onSubmit source is unavailable', () => {
    expect(stateDataFields.run(makeScanPayload()).severity).toBe('skip');
    expect(runWith(undefined).severity).toBe('skip');
    expect(
      stateDataFields.run(
        makeAdyenPayload(
          {},
          { onSubmitSources: ['state => post(state.data.paymentMethod)'] },
          { capturedRequests: sessionsRequests }
        )
      ).severity
    ).toBe('skip');
  });
});
