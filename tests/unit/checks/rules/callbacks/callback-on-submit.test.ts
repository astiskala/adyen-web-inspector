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

const flowType = requireCheck(ALL_CHECKS, 'flow-type');

const onSubmit = requireCheck(ALL_CHECKS, 'callback-on-submit');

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

describe('callback-on-submit', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload({}, { onSubmit: 'checkout' });
    expect(onSubmit.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { onSubmit: 'component' });
    const result = onSubmit.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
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

  it('passes for an Advanced flow page that calls an unrelated /sessions API', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmit: 'checkout' },
      { capturedRequests: [makeRequest('https://auth.example-idp.com/v1/sessions')] }
    );
    expect(onSubmit.run(payload).severity).toBe('pass');
    expect(flowType.run(payload).detail).toBe(
      'Advanced flow inferred from checkout configuration.'
    );
  });

  it('gives a notice when onSubmit makes payments for a detected session', () => {
    const payload = makeAdyenPayload(
      {},
      { onSubmit: 'checkout', hasSession: true },
      { capturedRequests: sessionsRequests }
    );
    const result = onSubmit.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toBe('onSubmit makes payments for a session.');
    expect(flowType.run(payload).title).toContain('Advanced flow');
    expect(flowType.run(payload).detail).toContain(
      'Sessions signals were also found (a Sessions API request and a session object in checkout configuration), but onSubmit is set'
    );
  });

  describe('component configuration fallback', () => {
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
  });

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-submit does not fail for an absent callback without direct checkout options', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { captured: makeCapturedConfig({ countryCode: 'SG' }) },
        }),
      });
      expect(onSubmit.run(payload).severity).toBe('skip');
    });

    it('callback-on-submit uses component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({ onSubmit: 'checkout' });
      expect(onSubmit.run(payload).severity).toBe('pass');
    });
  });
});
