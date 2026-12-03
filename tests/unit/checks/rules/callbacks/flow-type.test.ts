import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeAnalytics,
  makeCapturedCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const flowType = requireCheck(ALL_CHECKS, 'flow-type');

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

const checkoutShopperSessionsRequests = [
  makeRequest('https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/'),
];

describe('flow-type', () => {
  it('reports sessions flow when sessions API is captured', () => {
    const payload = makeScanPayload({
      capturedRequests: sessionsRequests,
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports advanced flow when checkout config is present and no sessions signal', () => {
    const payload = makeAdyenPayload({}, {});
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Advanced flow');
    expect(result.detail).toContain('checkout config');
  });

  it('includes analytics data signal in advanced flow description', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      { analytics: makeAnalytics({ flavor: 'components' }) }
    );
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Advanced flow');
    expect(result.detail).toContain('checkout analytics data');
  });

  it('reports unknown flow when no Adyen API requests captured', () => {
    const payload = makeScanPayload();
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Unknown');
  });

  it('reports sessions flow from checkoutshopper /sessions/ URL', () => {
    const payload = makeScanPayload({
      capturedRequests: checkoutShopperSessionsRequests,
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports sessions flow from checkoutshopper /sessions/{id}/setup URL', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/CS616abc/setup'
        ),
      ],
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
  });

  it('reports sessions flow when hasSession is true and no network match', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('session object in checkout configuration');
  });

  it('reports sessions flow from analytics sessionId signal', () => {
    const payload = makeScanPayload({
      analytics: makeAnalytics({ sessionId: 'session-id-123' }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('analytics sessionId');
  });

  it('prefers network detection over hasSession', () => {
    const payload = makeScanPayload({
      capturedRequests: sessionsRequests,
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
    });
    const result = flowType.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Sessions flow');
    expect(result.detail).toContain('Sessions API request');
  });

  describe('flow-type signal lists', () => {
    it('lists every Sessions signal', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: { component: { hasSession: true } },
        }),
        capturedRequests: sessionsRequests,
        analytics: makeAnalytics({ sessionId: 'S1' }),
      });

      expect(flowType.run(payload).detail).toBe(
        'Sessions flow inferred from a Sessions API request, a session object in checkout configuration, and an analytics sessionId.'
      );
    });
  });
});
