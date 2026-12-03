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

const onAdditionalDetails = requireCheck(ALL_CHECKS, 'callback-on-additional-details');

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

describe('callback-on-additional-details', () => {
  it('passes when callback is present at checkout level', () => {
    const payload = makeAdyenPayload({}, { onAdditionalDetails: 'checkout' });
    expect(onAdditionalDetails.run(payload).severity).toBe('pass');
  });

  it('warns when callback is present at component level only', () => {
    const payload = makeAdyenPayload({}, { onAdditionalDetails: 'component' });
    const result = onAdditionalDetails.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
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

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-additional-details uses component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({ onAdditionalDetails: 'checkout' });
      expect(onAdditionalDetails.run(payload).severity).toBe('pass');
    });
  });
});
