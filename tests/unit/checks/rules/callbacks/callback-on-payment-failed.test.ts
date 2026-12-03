import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
  makeAnalytics,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const onPaymentFailed = requireCheck(ALL_CHECKS, 'callback-on-payment-failed');

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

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
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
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

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-payment-failed uses component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({ onPaymentFailed: 'checkout' });
      expect(onPaymentFailed.run(payload).severity).toBe('pass');
    });
  });
});
