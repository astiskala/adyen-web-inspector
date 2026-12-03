import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
  makeAnalytics,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const onPaymentCompleted = requireCheck(ALL_CHECKS, 'callback-on-payment-completed');

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

const ADVANCED_DROP_IN_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#add';

const ADVANCED_COMPONENTS_CALLBACK_DOC =
  'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Components#add';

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
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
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

  describe('component configuration fallback', () => {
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
  });

  describe('partial checkoutConfig fallback', () => {
    it('callback-on-payment-completed does not fail for an absent callback without direct checkout options', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { captured: makeCapturedConfig({ countryCode: 'SG' }) },
        }),
      });
      expect(onPaymentCompleted.run(payload).severity).toBe('skip');
    });

    it('callback-on-payment-completed uses component configuration when checkoutConfig is partial', () => {
      const payload = makePartialCheckoutConfigPayload({ onPaymentCompleted: 'checkout' });
      expect(onPaymentCompleted.run(payload).severity).toBe('pass');
    });
  });
});
