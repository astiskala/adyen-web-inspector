import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeAnalytics,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import type { RenderedComponent } from '../../../../../src/shared/types';
import { requireCheck } from '../../requireCheck';

const multipleSubmissions = requireCheck(ALL_CHECKS, 'callback-multiple-submissions');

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

function rendered(type: string, isPayButtonShown: boolean): RenderedComponent {
  return { type, showPayButton: isPayButtonShown };
}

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

  describe('partial checkoutConfig fallback', () => {
    it('callback-multiple-submissions reads callback source from component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({
        onSubmit: 'checkout',
        onSubmitSources: [
          'async (state, component, actions) => { button.disabled = true; actions.resolve(result); }',
        ],
      });
      expect(multipleSubmissions.run(payload).severity).toBe('info');
    });
  });
});
