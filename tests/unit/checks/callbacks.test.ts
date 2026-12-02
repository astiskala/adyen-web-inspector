import { describe, it, expect } from 'vitest';
import { CALLBACK_CHECKS } from '../../../src/background/checks/callbacks';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
  makeAnalytics,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../fixtures/makeScanPayload';
import type {
  CheckoutAnalytics,
  CheckoutConfig,
  RenderedComponent,
} from '../../../src/shared/types';
import { requireCheck } from './requireCheck';

const flowType = requireCheck(CALLBACK_CHECKS, 'flow-type');
const onSubmit = requireCheck(CALLBACK_CHECKS, 'callback-on-submit');
const onSubmitSelectiveHandling = requireCheck(CALLBACK_CHECKS, 'callback-on-submit-filtering');
const onAdditionalDetails = requireCheck(CALLBACK_CHECKS, 'callback-on-additional-details');
const onPaymentCompleted = requireCheck(CALLBACK_CHECKS, 'callback-on-payment-completed');
const onPaymentFailed = requireCheck(CALLBACK_CHECKS, 'callback-on-payment-failed');
const onError = requireCheck(CALLBACK_CHECKS, 'callback-on-error');
const beforeSubmit = requireCheck(CALLBACK_CHECKS, 'callback-before-submit');
const actionsPattern = requireCheck(CALLBACK_CHECKS, 'callback-actions-pattern');
const multipleSubmissions = requireCheck(CALLBACK_CHECKS, 'callback-multiple-submissions');
const customPayButtonCompat = requireCheck(
  CALLBACK_CHECKS,
  'callback-custom-pay-button-compatibility'
);

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];
const checkoutShopperSessionsRequests = [
  makeRequest('https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/'),
];
const ADVANCED_DROP_IN_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#add';
const ADVANCED_COMPONENTS_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Components#add';
const SESSIONS_DROP_IN_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#configure';
const SESSIONS_COMPONENTS_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Components#configure';

function makePartialCheckoutConfigPayload(
  componentConfigOverrides: Parameters<typeof makeCheckoutConfig>[0] = {}
): ReturnType<typeof makeScanPayload> {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: {
        captured: makeCapturedConfig({ countryCode: 'SG' }),
        component: makeCheckoutConfig(componentConfigOverrides),
      },
    }),
  });
}

describe('flow-type', () => {
  it('reports sessions flow when sessions API is captured', () => {
    const payload = makeScanPayload({
      capturedRequests: sessionsRequests,
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports advanced flow when checkout config is present and no sessions signal', () => {
    const payload = makeAdyenPayload({}, {});
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Advanced flow');
    expect(result.detail).toContain('checkout config');
  });

  it('includes analytics data signal in advanced flow description', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      { analytics: makeAnalytics({ flavor: 'components' }) }
    );
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Advanced flow');
    expect(result.detail).toContain('checkout analytics data');
  });

  it('reports unknown flow when no Adyen API requests captured', () => {
    const payload = makeScanPayload();
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Unknown');
  });

  it('reports sessions flow from checkoutshopper /sessions/ URL', () => {
    const payload = makeScanPayload({
      capturedRequests: checkoutShopperSessionsRequests,
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports sessions flow from checkoutshopper /sessions/{id}/setup URL', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/CS616abc/setup'
        ),
      ],
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports sessions flow when hasSession is true and no network match', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('session object in checkout configuration');
  });

  it('reports sessions flow from analytics sessionId signal', () => {
    const payload = makeScanPayload({
      analytics: makeAnalytics({ sessionId: 'session-id-123' }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('analytics sessionId');
  });

  it('prefers network detection over hasSession', () => {
    const payload = makeScanPayload({
      capturedRequests: sessionsRequests,
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('Sessions API request');
  });
});

describe('callback-on-additional-details', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload({}, { onAdditionalDetails: 'checkout' });
    expect(onAdditionalDetails.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { onAdditionalDetails: 'component' });
    const result = onAdditionalDetails.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('fails when callback is missing on advanced flow', () => {
    const payload = makeAdyenPayload({}, {});
    expect(onAdditionalDetails.run(payload).severity).toBe('fail');
  });

  it('skips when no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(onAdditionalDetails.run(payload).severity).toBe('skip');
  });

  it('skips when missing and no full config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ onAdditionalDetails: undefined }) },
        },
      }),
    });
    expect(onAdditionalDetails.run(payload).severity).toBe('skip');
  });

  it('skips when sessions flow is detected', () => {
    const payload = makeAdyenPayload({}, {}, { capturedRequests: sessionsRequests });
    expect(onAdditionalDetails.run(payload).severity).toBe('skip');
  });
});

describe('callback-on-submit', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload({}, { onSubmit: 'checkout' });
    expect(onSubmit.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { onSubmit: 'component' });
    const result = onSubmit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('fails when callback is missing on advanced flow', () => {
    const payload = makeAdyenPayload({}, {});
    const result = onSubmit.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.title).toBe('onSubmit callback is missing.');
  });

  it('fails when callback is missing on inferred advanced flow (no network)', () => {
    const payload = makeAdyenPayload({}, {});
    expect(onSubmit.run(payload).severity).toBe('fail');
  });

  it('skips when sessions flow is detected', () => {
    const payload = makeAdyenPayload({}, {}, { capturedRequests: sessionsRequests });
    expect(onSubmit.run(payload).severity).toBe('skip');
  });

  it('warns that onSubmit overrides a detected session', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmit: 'checkout', hasSession: true },
      { capturedRequests: sessionsRequests }
    );
    const result = onSubmit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('onSubmit overrides the Sessions flow.');
    expect(flowType.run(payload).title).toContain('Advanced flow');
    expect(flowType.run(payload).detail).toContain(
      'Sessions signals were also found (a Sessions API request and a session object in checkout configuration), but onSubmit is set'
    );
  });
});

describe('callback-on-submit-filtering', () => {
  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('skip');
  });

  it('requests manual review when onSubmit has no obvious selective filters', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          'onSubmit: async (state, component, actions) => { const result = await submit(state.data); actions.resolve(result); }',
        ],
      }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
  });

  it('warns when paymentMethod.type filtering has no fallback branch', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { actions.resolve(result); } }",
        ],
      }
    );

    const result = onSubmitSelectiveHandling.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('payment methods');
  });

  it('warns when both payment method and action code are filtered without fallback', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { return; } switch (resultCode) { case 'Authorised': actions.resolve(result); break; } }",
        ],
      }
    );
    const result = onSubmitSelectiveHandling.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('payment methods');
    expect(result.detail).toContain('action codes');
  });

  it('warns when if-body is a single statement without else', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') actions.resolve(result); }",
        ],
      }
    );
    const result = onSubmitSelectiveHandling.run(payload);
    expect(result.severity).toBe('warn');
  });

  it('warns when action code switch has no default branch', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { switch (resultCode) { case 'Authorised': actions.resolve(result); break; } }",
        ],
      }
    );

    const result = onSubmitSelectiveHandling.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('action codes');
  });

  it('requests manual review when selective filtering includes an else fallback', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { actions.resolve(cardResult); } else { actions.resolve(otherResult); } }",
        ],
      }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
  });

  it.each([
    [
      'a method-specific branch falls through to shared resolution',
      "if (state.data.paymentMethod.type === 'scheme') { state.data.storePaymentMethod = true; } const result = await pay(state.data); actions.resolve(result);",
    ],
    [
      'a method-specific branch resolves and returns before shared resolution',
      "if (state.data.paymentMethod.type === 'paypal') { actions.resolve(await payPal(state.data)); return; } actions.resolve(await pay(state.data));",
    ],
    [
      'a method switch without default falls through to shared resolution',
      "switch (state.data.paymentMethod.type) { case 'scheme': state.data.foo = 1; break; } actions.resolve(await pay(state.data));",
    ],
  ])('requests manual review when %s', (_case, body) => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: [`onSubmit: async (state, component, actions) => { ${body} }`] }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
  });

  it('does not warn when a method-specific branch falls through to a helper that receives actions', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { state.data.storePaymentMethod = true; } return submitPayment(state.data, actions); }",
        ],
      }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('info');
  });

  it.each([
    [
      'a method-specific branch returns without resolving',
      "if (state.data.paymentMethod.type === 'scheme') { return; } actions.resolve(await pay(state.data));",
    ],
    [
      'a method switch case throws without resolving',
      "switch (state.data.paymentMethod.type) { case 'paypal': throw new Error('unsupported'); } actions.resolve(await pay(state.data));",
    ],
  ])('warns when %s', (_case, body) => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: [`onSubmit: async (state, component, actions) => { ${body} }`] }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('warn');
  });

  it('skips when flow is Sessions', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: ["if (resultCode === 'Authorised') { actions.resolve(result); }"] },
      { capturedRequests: sessionsRequests }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('skip');
  });

  it('skips when onSubmit source is unavailable', () => {
    const payload = makeAdyenPayload({}, {});
    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('skip');
  });

  it('does not pass an unrecognised callback source', () => {
    const payload = makeAdyenPayload({}, { onSubmitSources: ['doSomething()'] });
    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('info');
  });

  it('requests manual review when captured callback source may be truncated', () => {
    const payload = makeAdyenPayload({}, { onSubmitSources: ['a'.repeat(1200)] });
    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
  });
});

describe('callback-on-submit-state-data', () => {
  const stateData = requireCheck(CALLBACK_CHECKS, 'callback-on-submit-state-data');
  const runWith = (onSubmitSource: string | undefined): ReturnType<typeof stateData.run> =>
    stateData.run(
      makeAdyenPayload(
        {},
        onSubmitSource === undefined ? {} : { onSubmitSources: [onSubmitSource] }
      )
    );

  it.each([
    '(state, component, actions) => { post({ paymentMethod: state.data.paymentMethod, amount }); }',
    '(state, component, actions) => { const { paymentMethod, browserInfo } = state.data; post({ paymentMethod, browserInfo }); }',
    '(state, component, actions) => { console.log(state.data); post({ paymentMethod: state.data.paymentMethod }); }',
  ])('reports selected state.data fields without implying server safety: %s', (source) => {
    const result = runWith(source);
    expect(result.severity).toBe('info');
    expect(result.detail).toContain('server must allowlist');
    expect(result.detail).toContain('Inspector cannot inspect your server');
  });

  it.each([
    'async (state, component, actions) => { const result = await makePayment(state.data); actions.resolve(result); }',
    'onSubmit: async (state, component, actions) => { await fetch("/payments", { body: JSON.stringify({ ...state.data, browserInfo }) }); }',
    'async onSubmit(s, component, actions) { const res = await api(s?.data); actions.resolve(res); }',
    '($state, component, actions) => submit($state.data)',
    'function (state, component, actions) { const body = { data: state.data }; post(body); }',
    '(state) => { const { clientStateDataIndicator, ...rest } = state.data; post(rest); }',
  ])('requests manual review of the server when state.data is passed on whole: %s', (source) => {
    const result = runWith(source);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('Forwarding state.data to your server is expected.');
    expect(result.detail).toContain('Inspector cannot inspect your server');
    expect(result.remediation).toContain('copy only expected state.data fields into /payments');
    expect(result.remediation).toContain('check paymentMethod.type against the methods you offer');
    expect(result.remediation).toContain(
      'Take amount, reference, merchantAccount, and returnUrl from your server’s order record.'
    );
    expect(result.remediation).toContain(
      'If clientStateDataIndicator reaches Adyen, review the allowlist; removing the flag alone fixes nothing.'
    );
    expect(result.remediation).toContain(
      'In test, add a harmless extra field to state.data, make a test payment, and check the Adyen API logs to see if it arrived.'
    );
  });

  it('warns when onSubmit combines state.data with fields the server should set', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          '(state, component, actions) => fetch("/payments", { body: JSON.stringify({ ...state.data, amount: cart.total, reference }) })',
        ],
      },
      { analytics: makeAnalytics({ flavor: 'dropin' }) }
    );
    const result = stateData.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('onSubmit sets amount and reference together with state.data');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#make-a-payment'
    );
  });

  it('links Components docs for non-Drop-in integrations', () => {
    expect(runWith('(state) => post(state.data)').docsUrl).toContain(
      'integration=Components#make-a-payment'
    );
  });

  it('requests manual review when selected fields are found in truncated source', () => {
    const source = `(state, component, actions) => { post({ paymentMethod: state.data.paymentMethod }); ${'x'.repeat(1200)}`;
    const result = runWith(source);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('may be truncated');
  });

  it('requests manual review when truncation leaves forwarding unknown', () => {
    expect(runWith('x'.repeat(1200))).toMatchObject({ severity: 'notice', impact: 'manual' });
  });

  it.each([
    '(state, component, actions) => { submit(state); }',
    '({ data }, component, actions) => submit(data)',
    '(state, component, actions) => { if (state.isValid) submit(); }',
    '(state, component, actions) => { log(state.data.paymentMethod.type); }',
    '(state, component, actions) => { post({ paymentMethod: store.state.data }); }',
    'doSomething()',
    'handler',
    'function () { submit(arguments[0]); }',
    '(state',
  ])('reports uncertainty when forwarding cannot be classified: %s', (source) => {
    expect(runWith(source).severity).toBe('info');
  });

  it('skips when config, source, or Advanced flow evidence is unavailable', () => {
    expect(stateData.run(makeScanPayload()).severity).toBe('skip');
    expect(runWith(undefined).severity).toBe('skip');
    const sessions = makeAdyenPayload(
      {},
      { onSubmitSources: ['(state) => submit(state.data.paymentMethod)'] },
      { capturedRequests: sessionsRequests }
    );
    expect(stateData.run(sessions).severity).toBe('skip');
  });
});

describe('callback-on-submit-state-data-fields', () => {
  const stateDataFields = requireCheck(CALLBACK_CHECKS, 'callback-on-submit-state-data-fields');
  const runWith = (onSubmitSource: string | undefined): ReturnType<typeof stateDataFields.run> =>
    stateDataFields.run(
      makeAdyenPayload(
        {},
        onSubmitSource === undefined ? {} : { onSubmitSources: [onSubmitSource] }
      )
    );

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
    expect(result.detail).toContain('may be truncated');
    expect(result.docsUrl).toContain('integration=Components#make-a-payment');
  });

  it('reports uncertainty when forwarding cannot be classified', () => {
    expect(runWith('(state) => post(state)').severity).toBe('info');
  });

  it('does not infer omissions from truncated source, even if forwarding is unknown', () => {
    expect(runWith('x'.repeat(1200)).severity).toBe('notice');
  });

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

describe('callback-on-payment-completed', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload(
      {},
      { onPaymentCompleted: 'checkout' },
      { capturedRequests: sessionsRequests }
    );
    expect(onPaymentCompleted.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload(
      {},
      { onPaymentCompleted: 'component' },
      { capturedRequests: sessionsRequests }
    );
    const result = onPaymentCompleted.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('fails for sessions flow when missing', () => {
    const payload = makeAdyenPayload({}, {}, { capturedRequests: sessionsRequests });
    const result = onPaymentCompleted.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.docsUrl).toBe(SESSIONS_COMPONENTS_CALLBACK_DOC);
    expect(result.detail).toContain('shopper-facing UI');
    expect(result.detail).toContain('webhooks');
  });

  it('warns for advanced flow when missing', () => {
    const payload = makeAdyenPayload({}, {});
    const result = onPaymentCompleted.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.docsUrl).toBe(ADVANCED_COMPONENTS_CALLBACK_DOC);
    expect(result.detail).toContain('confirmation or next-step UI');
    expect(result.detail).toContain('webhooks');
  });

  it('warns when advanced flow is inferred from config (no network)', () => {
    const payload = makeAdyenPayload({}, {});
    expect(onPaymentCompleted.run(payload).severity).toBe('warn');
  });

  it('skips when no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(onPaymentCompleted.run(payload).severity).toBe('skip');
  });

  it('skips when missing and no full config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ onPaymentCompleted: undefined }) },
        },
      }),
    });
    expect(onPaymentCompleted.run(payload).severity).toBe('skip');
  });

  it('fails for sessions flow detected via hasSession (no network)', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }, true),
        },
      }),
    });
    expect(onPaymentCompleted.run(payload).severity).toBe('fail');
  });

  it('uses the Drop-in advanced docs link when flavor is Drop-in', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        analytics: makeAnalytics({ flavor: 'dropin' }),
      }
    );
    expect(onPaymentCompleted.run(payload).docsUrl).toBe(ADVANCED_DROP_IN_CALLBACK_DOC);
  });
});

describe('callback-on-payment-failed', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload(
      {},
      { onPaymentFailed: 'checkout' },
      { capturedRequests: sessionsRequests }
    );
    expect(onPaymentFailed.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload(
      {},
      { onPaymentFailed: 'component' },
      { capturedRequests: sessionsRequests }
    );
    const result = onPaymentFailed.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('fails for sessions flow when missing', () => {
    const payload = makeAdyenPayload({}, {}, { capturedRequests: sessionsRequests });
    const result = onPaymentFailed.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.docsUrl).toBe(SESSIONS_COMPONENTS_CALLBACK_DOC);
    expect(result.detail).toContain('refused and error payment outcomes');
  });

  it('warns for advanced flow when missing', () => {
    const payload = makeAdyenPayload({}, {});
    const result = onPaymentFailed.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.docsUrl).toBe(ADVANCED_COMPONENTS_CALLBACK_DOC);
    expect(result.detail).toContain('shopper recovery');
  });

  it('warns when advanced flow is inferred from config (no network)', () => {
    const payload = makeAdyenPayload({}, {});
    expect(onPaymentFailed.run(payload).severity).toBe('warn');
  });

  it('skips when no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(onPaymentFailed.run(payload).severity).toBe('skip');
  });

  it('skips when missing and no full config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ onPaymentFailed: undefined }) },
        },
      }),
    });
    expect(onPaymentFailed.run(payload).severity).toBe('skip');
  });

  it('uses the Drop-in Sessions docs link when flavor is Drop-in', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        capturedRequests: sessionsRequests,
        analytics: makeAnalytics({ flavor: 'dropin' }),
      }
    );
    expect(onPaymentFailed.run(payload).docsUrl).toBe(SESSIONS_DROP_IN_CALLBACK_DOC);
  });
});

describe('callback-on-error', () => {
  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(onError.run(payload).severity).toBe('skip');
  });

  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload({}, { onError: 'checkout' });
    expect(onError.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { onError: 'component' });
    const result = onError.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('fails when callback is missing', () => {
    const payload = makeAdyenPayload({}, { onError: undefined });
    const result = onError.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.title).toBe('onError callback is missing.');
    expect(result.detail).toContain('technical checkout failures can fail silently');
  });

  it('skips when missing and no full config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: { 'adyen-request': makeCheckoutConfig({ onError: undefined }) },
        },
      }),
    });
    expect(onError.run(payload).severity).toBe('skip');
  });
});

describe('callback-before-submit', () => {
  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(beforeSubmit.run(payload).severity).toBe('skip');
  });

  it('passes when callback is present at checkout level in Sessions flow', () => {
    const payload = makeAdyenPayload({}, { beforeSubmit: 'checkout', hasSession: true });
    expect(beforeSubmit.run(payload).severity).toBe('pass');
  });

  it('warns that beforeSubmit is never called in Advanced flow', () => {
    const payload = makeAdyenPayload(
      {},
      { beforeSubmit: 'checkout', onSubmit: 'checkout', hasSession: true }
    );
    const result = beforeSubmit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('beforeSubmit has no effect in the Advanced flow.');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { beforeSubmit: 'component', hasSession: true });
    const result = beforeSubmit.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('component level');
  });

  it('skips when partial configuration cannot show beforeSubmit is absent', () => {
    const result = beforeSubmit.run(makePartialCheckoutConfigPayload());
    expect(result.severity).toBe('skip');
    expect(result.detail).toBe('Callback absence could not be verified in partial config.');
  });

  it('returns info when callback is absent', () => {
    const payload = makeAdyenPayload({}, { beforeSubmit: undefined });
    expect(beforeSubmit.run(payload).severity).toBe('info');
  });
});

describe('callback-actions-pattern', () => {
  const V6_VERSION = { detected: '6.31.0', source: 'metadata', latest: '6.40.0' } as const;

  it('passes when onSubmit uses v6 actions.resolve pattern', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: ['async (state, component, actions) => { actions.resolve(result); }'] }
    );
    expect(actionsPattern.run(payload).severity).toBe('pass');
  });

  it('warns when onSubmit uses v5 component pattern', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: ['function(state, component) { component.setStatus("loading"); }'] },
      { versionInfo: V6_VERSION }
    );
    expect(actionsPattern.run(payload).severity).toBe('warn');
  });

  it('returns info when pattern cannot be determined', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: ['doSomething()'] },
      { versionInfo: V6_VERSION }
    );
    expect(actionsPattern.run(payload).severity).toBe('info');
  });

  it('skips when no config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(actionsPattern.run(payload).severity).toBe('skip');
  });

  it('skips when no onSubmitSource', () => {
    const payload = makeAdyenPayload({}, {});
    expect(actionsPattern.run(payload).severity).toBe('skip');
  });

  it('skips when flow is not advanced', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmitSources: ['actions.resolve(result);'] },
      { capturedRequests: sessionsRequests }
    );
    expect(actionsPattern.run(payload).severity).toBe('skip');
  });
});

describe('callback-multiple-submissions', () => {
  it('skips when no checkout config present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(multipleSubmissions.run(payload).severity).toBe('skip');
  });

  it('reports a possible onSubmit guard without asserting it works at runtime', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: ['onSubmit: (state, component, actions) => { btn.disabled = true; }'],
      }
    );
    expect(multipleSubmissions.run(payload).severity).toBe('info');
  });

  it('reports a possible beforeSubmit guard in Sessions flow only', () => {
    const beforeSubmitSources = [
      'beforeSubmit: (state, component, actions) => { setLoading(true); }',
    ];
    const sessions = makeAdyenPayload({}, { beforeSubmitSources, hasSession: true });
    const advanced = makeAdyenPayload({}, { beforeSubmitSources });
    expect(multipleSubmissions.run(sessions).severity).toBe('info');
    expect(multipleSubmissions.run(advanced).severity).toBe('skip');
  });

  it('skips when combined source is empty', () => {
    const payload = makeAdyenPayload({}, { onSubmitSources: [''], beforeSubmitSources: [''] });
    expect(multipleSubmissions.run(payload).severity).toBe('skip');
  });

  it('returns notice when no prevention pattern detected', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: ['onSubmit: (state, component, actions) => { console.log("clicked"); }'],
      }
    );
    expect(multipleSubmissions.run(payload).severity).toBe('notice');
  });

  it.each<[string, Parameters<typeof makeCheckoutConfig>[0], RenderedComponent[]]>([
    ['a component rendered without its button', {}, [rendered('scheme', false)]],
    ['AdyenCheckout hides pay buttons', { showPayButton: false }, [rendered('scheme', true)]],
    [
      'a method configuration hides its button',
      { hiddenPayButtonMethods: ['paypal'] },
      [rendered('scheme', true)],
    ],
    ['no component reported its button', {}, []],
  ])('keeps the manual-review notice when %s', (_case, config, components) => {
    const payload = makeAdyenPayload(
      {},
      { ...config, onSubmitSources: ['(state, component, actions) => { actions.resolve(r); }'] },
      { analytics: makeAnalytics({}, { rendered: components }) }
    );
    expect(multipleSubmissions.run(payload).severity).toBe('notice');
  });

  it('reports the built-in pay button guard when every component shows its own button', () => {
    const payload = makeAdyenPayload(
      {},
      {
        showPayButton: true,
        onSubmitSources: ['(state, component, actions) => { actions.resolve(r); }'],
      },
      {
        analytics: makeAnalytics(
          {},
          { rendered: [rendered('scheme', true), rendered('paypal', true)] }
        ),
      }
    );
    const result = multipleSubmissions.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toBe(
      'The pay buttons Adyen Web renders are disabled while a payment is submitted.'
    );
  });
});

function rendered(type: string, isPayButtonShown: boolean): RenderedComponent {
  return { type, showPayButton: isPayButtonShown };
}

function payButtonPayload(
  events: Partial<Omit<CheckoutAnalytics, 'sdk'>> | null,
  config: Parameters<typeof makeCheckoutConfig>[0] = {}
): ReturnType<typeof makeScanPayload> {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedCheckoutConfig(config, true) },
    }),
    analytics: events === null ? null : makeAnalytics({}, events),
  });
}

describe('callback-custom-pay-button-compatibility', () => {
  it('skips when no checkout configuration or analytics events were captured', () => {
    const result = customPayButtonCompat.run(makeScanPayload());
    expect(result.severity).toBe('skip');
    expect(result.detail).toBe('Checkout config not detected.');
  });

  it('skips with rescan guidance when no component reported its pay button', () => {
    const result = customPayButtonCompat.run(payButtonPayload({ paymentMethods: ['paypal'] }));
    expect(result.severity).toBe('skip');
    expect(result.detail).toContain('analytics');
    expect(result.detail).toContain('10 seconds');
  });

  it('passes when every rendered component shows its own pay button', () => {
    const payload = payButtonPayload({
      rendered: [rendered('paypal', true), rendered('klarna', true), rendered('scheme', false)],
      paymentMethods: ['paypal', 'klarna', 'scheme'],
    });
    expect(customPayButtonCompat.run(payload).severity).toBe('pass');
  });

  it('passes for selective onSubmit handling when PayPal keeps its own button', () => {
    const payload = payButtonPayload(
      { rendered: [rendered('scheme', true), rendered('paypal', true)] },
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { actions.resolve(r); } }",
        ],
        beforeSubmit: 'checkout',
      }
    );
    expect(customPayButtonCompat.run(payload).severity).toBe('pass');
  });

  it('fails when PayPal rendered without its pay button', () => {
    const result = customPayButtonCompat.run(
      payButtonPayload({ rendered: [rendered('paypal', false)] })
    );
    expect(result.severity).toBe('fail');
    expect(result.title).toBe('Custom pay button used with unsupported payment methods: PayPal.');
    expect(result.detail).toContain('PayPal rendered with showPayButton: false');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/web-best-practices/#unsupported-payment-methods'
    );
  });

  it('warns for Klarna variants but ignores standalone Click to Pay showPayButton', () => {
    const result = customPayButtonCompat.run(
      payButtonPayload({
        rendered: [
          rendered('klarna_account', false),
          rendered('klarna_paynow', false),
          rendered('clicktopay', false),
        ],
      })
    );
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('Custom pay button used with unsupported payment methods: Klarna.');
  });

  it('fails for Drop-in configuration that hides PayPal before the shopper selects it', () => {
    const result = customPayButtonCompat.run(
      payButtonPayload(null, { hiddenPayButtonMethods: ['paypal', 'ideal'] })
    );
    expect(result.severity).toBe('fail');
    expect(result.detail).toContain(
      'PayPal has showPayButton: false in paymentMethodsConfiguration'
    );
  });

  it('flags offered methods that inherit showPayButton: false from AdyenCheckout', () => {
    const result = customPayButtonCompat.run(
      payButtonPayload(
        { rendered: [rendered('scheme', false)], paymentMethods: ['scheme', 'klarna'] },
        { showPayButton: false }
      )
    );
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('Klarna inherits showPayButton: false from AdyenCheckout');
  });

  it('flags methods offered in paymentMethodsResponse that have not rendered yet', () => {
    const result = customPayButtonCompat.run(
      payButtonPayload(
        { rendered: [rendered('scheme', false)], paymentMethods: ['dropin', 'scheme'] },
        { showPayButton: false, offeredPaymentMethods: ['scheme', 'paypal'] }
      )
    );
    expect(result.severity).toBe('fail');
    expect(result.detail).toContain('PayPal inherits showPayButton: false from AdyenCheckout');
  });

  it('lets the showPayButton a component rendered with override inherited configuration', () => {
    const payload = payButtonPayload(
      { rendered: [rendered('paypal', true)], paymentMethods: ['paypal', 'scheme'] },
      { showPayButton: false, hiddenPayButtonMethods: ['paypal'] }
    );
    expect(customPayButtonCompat.run(payload).severity).toBe('pass');
  });

  it('does not flag AdyenCheckout showPayButton: false for methods that are not offered', () => {
    const payload = payButtonPayload(
      { rendered: [rendered('scheme', false)], paymentMethods: ['scheme'] },
      { showPayButton: false }
    );
    expect(customPayButtonCompat.run(payload).severity).toBe('pass');
  });

  it.each([
    ['the Card component rendered without its button', [rendered('scheme', false)], {}],
    ['Drop-in configuration hides the card button', [], { hiddenPayButtonMethods: ['card'] }],
  ])('does not flag Click to Pay inside Card when %s', (_case, components, config) => {
    const result = customPayButtonCompat.run(
      payButtonPayload({ rendered: components, paymentMethods: ['scheme', 'clicktopay'] }, config)
    );
    expect(result.severity).not.toBe('warn');
    expect(result.severity).not.toBe('fail');
  });

  it('does not flag Click to Pay when it is disabled on Card or was never loaded', () => {
    const disabled = payButtonPayload({
      rendered: [{ type: 'scheme', showPayButton: false, clickToPayDisabled: true }],
      paymentMethods: ['scheme', 'clicktopay'],
    });
    const notLoaded = payButtonPayload({
      rendered: [rendered('scheme', false)],
      paymentMethods: ['scheme'],
    });
    expect(customPayButtonCompat.run(disabled).severity).toBe('pass');
    expect(customPayButtonCompat.run(notLoaded).severity).toBe('pass');
  });
});

describe('component configuration fallback', () => {
  it('callback-on-error uses component configuration when checkoutConfig is null', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ onError: 'checkout' }),
        },
      }),
      capturedRequests: sessionsRequests,
    });
    const result = onError.run(payload);
    expect(result.severity).toBe('pass');
  });

  it('callback-on-payment-completed uses component configuration when checkoutConfig is null', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ onPaymentCompleted: 'checkout' }),
        },
      }),
      capturedRequests: sessionsRequests,
    });
    const result = onPaymentCompleted.run(payload);
    expect(result.severity).toBe('pass');
  });

  it('callback-on-submit uses component configuration in advanced flow', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ onSubmit: 'checkout' }),
        },
      }),
    });
    const result = onSubmit.run(payload);
    expect(result.severity).toBe('pass');
  });

  it('callback-before-submit uses component configuration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ beforeSubmit: 'checkout' }),
        },
      }),
      capturedRequests: sessionsRequests,
    });
    const result = beforeSubmit.run(payload);
    expect(result.severity).not.toBe('skip');
  });
});

describe('partial checkoutConfig fallback', () => {
  it('does not report absent callbacks as failures without direct checkout options', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: { captured: makeCapturedConfig({ countryCode: 'SG' }) },
      }),
    });
    expect(onSubmit.run(payload).severity).toBe('skip');
    expect(onError.run(payload).severity).toBe('skip');
    expect(onPaymentCompleted.run(payload).severity).toBe('skip');
  });

  it('callback-on-submit uses component configuration when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({ onSubmit: 'checkout' });
    expect(onSubmit.run(payload).severity).toBe('pass');
  });

  it('callback-on-additional-details uses component configuration when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({ onAdditionalDetails: 'checkout' });
    expect(onAdditionalDetails.run(payload).severity).toBe('pass');
  });

  it('callback-on-payment-completed uses component configuration when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({ onPaymentCompleted: 'checkout' });
    expect(onPaymentCompleted.run(payload).severity).toBe('pass');
  });

  it('callback-on-payment-failed uses component configuration when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({ onPaymentFailed: 'checkout' });
    expect(onPaymentFailed.run(payload).severity).toBe('pass');
  });

  it('callback-on-error uses component configuration when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({ onError: 'checkout' });
    expect(onError.run(payload).severity).toBe('pass');
  });

  it('source-based callback checks use componentConfig when checkoutConfig is partial', () => {
    const payload = makePartialCheckoutConfigPayload({
      onSubmit: 'checkout',
      onSubmitSources: [
        'async (state, component, actions) => { button.disabled = true; actions.resolve(result); }',
      ],
    });

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
    expect(actionsPattern.run(payload).severity).toBe('pass');
    expect(multipleSubmissions.run(payload).severity).toBe('info');
  });
});

describe('flow-type signal lists', () => {
  it('lists every Sessions signal', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: { component: { hasSession: true } },
      }),
      capturedRequests: sessionsRequests,
      analytics: makeAnalytics({ sessionId: 'S1' }),
    });

    expect(flowType.run(payload).detail).toBe(
      'Sessions flow inferred from a Sessions API request, a session object in checkout configuration, and an analytics sessionId.'
    );
  });
});

describe('callback-on-submit-filtering source parsing', () => {
  it('reads conditions with nested parentheses', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if ((state.data.paymentMethod.type === 'scheme')) { actions.resolve(result); } }",
        ],
      }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('warn');
  });

  it('does not flag a filter whose block was cut off before it closed', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          "onSubmit: (state, component, actions) => { if (state.data.paymentMethod.type === 'scheme') { actions.resolve(",
        ],
      }
    );

    expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
  });
});
