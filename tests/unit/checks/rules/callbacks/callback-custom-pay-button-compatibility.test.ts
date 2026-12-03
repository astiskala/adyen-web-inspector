import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { makeCheckoutConfig } from '../../../../fixtures/makeScanPayload';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeAnalytics,
  makeCapturedCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import type { CheckoutAnalytics, RenderedComponent } from '../../../../../src/shared/types';
import { requireCheck } from '../../requireCheck';

const customPayButtonCompat = requireCheck(ALL_CHECKS, 'callback-custom-pay-button-compatibility');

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
    expect(result.detail).toBe('Checkout configuration not detected.');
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

  it('does not flag Click to Pay when it was never loaded', () => {
    const notLoaded = payButtonPayload({
      rendered: [rendered('scheme', false)],
      paymentMethods: ['scheme'],
    });
    expect(customPayButtonCompat.run(notLoaded).severity).toBe('pass');
  });
});
