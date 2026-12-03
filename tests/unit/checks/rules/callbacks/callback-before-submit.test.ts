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

const beforeSubmit = requireCheck(ALL_CHECKS, 'callback-before-submit');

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
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toContain('component level');
    expect(result.docsUrl).toContain('/sessions-flow');
  });

  it('skips when partial configuration cannot show beforeSubmit is absent', () => {
    const result = beforeSubmit.run(makePartialCheckoutConfigPayload());
    expect(result.severity).toBe('skip');
    expect(result.detail).toBe(
      'Callback absence cannot be verified in partial checkout configuration.'
    );
  });

  it('returns info when callback is absent', () => {
    const payload = makeAdyenPayload({}, { beforeSubmit: undefined });
    expect(beforeSubmit.run(payload)).toMatchObject({
      severity: 'info',
      title: 'beforeSubmit callback is not set.',
    });
  });

  describe('component configuration fallback', () => {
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
});
