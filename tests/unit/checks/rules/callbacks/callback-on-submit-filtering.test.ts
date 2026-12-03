import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const onSubmitSelectiveHandling = requireCheck(ALL_CHECKS, 'callback-on-submit-filtering');

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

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

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-submit-filtering reads callback source from component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({
        onSubmit: 'checkout',
        onSubmitSources: [
          'async (state, component, actions) => { button.disabled = true; actions.resolve(result); }',
        ],
      });
      expect(onSubmitSelectiveHandling.run(payload).severity).toBe('notice');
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
});
