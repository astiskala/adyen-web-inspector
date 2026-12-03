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

const onError = requireCheck(ALL_CHECKS, 'callback-on-error');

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
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toContain('component level');
  });

  it('warns when callback is missing, because Adyen documents onError as optional', () => {
    const payload = makeAdyenPayload({}, { onError: undefined });
    const result = onError.run(payload);
    expect(result).toMatchObject({ severity: 'warn', impact: 'medium' });
    expect(result.title).toBe('onError callback is missing.');
    expect(result.detail).toContain('technical checkout failures can fail silently');
    expect(result.docsUrl).toContain('/advanced-flow');
  });

  it('links the Sessions flow guide when the callback is missing in Sessions flow', () => {
    const payload = makeAdyenPayload({}, { onError: undefined, hasSession: true });
    expect(onError.run(payload).docsUrl).toContain('/sessions-flow');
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
  });

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-error does not fail for an absent callback without direct checkout options', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { captured: makeCapturedConfig({ countryCode: 'SG' }) },
        }),
      });
      expect(onError.run(payload).severity).toBe('skip');
    });

    it('callback-on-error uses component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({ onError: 'checkout' });
      expect(onError.run(payload).severity).toBe('pass');
    });
  });
});
