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

const actionsPattern = requireCheck(ALL_CHECKS, 'callback-actions-pattern');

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

  describe('partial checkoutConfig fallback', () => {
    it('callback-actions-pattern reads callback source from component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({
        onSubmit: 'checkout',
        onSubmitSources: [
          'async (state, component, actions) => { button.disabled = true; actions.resolve(result); }',
        ],
      });
      expect(actionsPattern.run(payload).severity).toBe('pass');
    });
  });
});
