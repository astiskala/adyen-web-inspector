import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeAdyenPayload,
  makeScanPayload,
  makeCheckoutPage,
  makeCapturedConfig,
  makeRequest,
} from '../../../../fixtures/makeScanPayload';
import { DF_IFRAME_NAME } from '../../../../../src/shared/constants';
import { requireCheck } from '../../requireCheck';

const riskIframe = requireCheck(ALL_CHECKS, 'risk-df-iframe');

const riskNotDisabled = requireCheck(ALL_CHECKS, 'risk-module-not-disabled');

describe('risk-df-iframe', () => {
  it('retains the fingerprint request fallback when the live iframe is gone', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasDropinDOM: true }),
      capturedRequests: [
        makeRequest('https://checkoutshopper-test.adyen.com/assets/html/test_X/dfp.1.0.0.html'),
      ],
    });
    expect(riskIframe.run(payload).severity).toBe('pass');
  });

  it('passes for an iframe observed earlier and removed by the SDK', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasDropinDOM: true, deviceFingerprintObserved: true }),
    });
    expect(riskIframe.run(payload).severity).toBe('pass');
  });

  it('passes when dfIframe is present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [{ name: DF_IFRAME_NAME, src: 'https://live.adyen.com/dfIframe' }],
      }),
    });
    expect(riskIframe.run(payload).severity).toBe('pass');
  });

  it('warns when dfIframe is absent', () => {
    const payload = makeAdyenPayload();
    expect(riskIframe.run(payload)).toMatchObject({ severity: 'notice', impact: 'manual' });
  });

  it('does not warn twice when the merchant disabled risk data collection', () => {
    const payload = makeAdyenPayload({}, { riskEnabled: false });
    const result = riskIframe.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.detail).toContain('disabled in checkout configuration');
    expect(riskNotDisabled.run(payload).severity).toBe('warn');
  });

  it('still expects the iframe when only page JSON says risk is disabled', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }, true),
          inferred: { 'page-json': { riskEnabled: false } },
        },
      }),
    });
    expect(riskIframe.run(payload)).toMatchObject({ severity: 'notice', impact: 'manual' });
  });

  it('skips when no active Adyen checkout is detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ iframes: [] }),
    });
    expect(riskIframe.run(payload).severity).toBe('skip');
  });
});
