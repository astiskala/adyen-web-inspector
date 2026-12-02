import { describe, it, expect } from 'vitest';
import { RISK_CHECKS } from '../../../src/background/checks/risk-module';
import {
  makeAdyenPayload,
  makeScanPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeCapturedConfig,
} from '../../fixtures/makeScanPayload';
import { DF_IFRAME_NAME } from '../../../src/shared/constants';
import { requireCheck } from './requireCheck';

const riskIframe = requireCheck(RISK_CHECKS, 'risk-df-iframe');
const riskNotDisabled = requireCheck(RISK_CHECKS, 'risk-module-not-disabled');

describe('risk-df-iframe', () => {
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
    expect(riskIframe.run(payload).severity).toBe('warn');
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
    expect(riskIframe.run(payload).severity).toBe('warn');
  });

  it('skips when no active Adyen checkout is detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ iframes: [] }),
    });
    expect(riskIframe.run(payload).severity).toBe('skip');
  });
});

describe('risk-module-not-disabled', () => {
  it('skips when checkout config is not detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('skip');
  });

  it('passes when riskEnabled is not explicitly false in verified checkout config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X', environment: 'test' }, true),
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('pass');
    expect(riskNotDisabled.run(payload).title).toContain('not explicitly disabled');
  });

  it('warns when riskEnabled is false', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({
            clientKey: 'test_X',
            environment: 'test',
            riskEnabled: false,
          }),
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('warn');
  });

  it('skips when the risk setting is absent from partial config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }),
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('skip');
  });

  it('detects a disabled setting in a component when captured config is partial', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_X' }),
          component: { riskEnabled: false },
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('warn');
  });

  it('skips when riskEnabled is undefined and no full config', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          inferred: {
            'adyen-request': {
              clientKey: 'test_X',
              environment: 'test',
            },
          },
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('skip');
  });
});

describe('component configuration fallback', () => {
  it('risk-module-not-disabled uses component configuration when checkoutConfig is null', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ riskEnabled: false }),
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('warn');
  });

  it('risk-module-not-disabled passes when riskEnabled is true via component configuration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ riskEnabled: true }),
        },
      }),
    });
    expect(riskNotDisabled.run(payload).severity).toBe('pass');
  });
});

describe('risk-card-holder-name', () => {
  const riskHolderName = requireCheck(RISK_CHECKS, 'risk-card-holder-name');

  it('skips when no new-card form is rendered', () => {
    expect(riskHolderName.run(makeScanPayload()).severity).toBe('skip');
    const storedCardOnly = makeScanPayload({
      page: makeCheckoutPage({ hasCardDOM: true, hasNewCardFormDOM: false }),
    });
    expect(riskHolderName.run(storedCardOnly).severity).toBe('skip');
  });

  it('passes when the card form shows a holder name field', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true, hasCardHolderNameDOM: true }),
    });
    expect(riskHolderName.run(payload).severity).toBe('pass');
  });

  it('requests manual review when the card form has no holder name field', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true, hasCardHolderNameDOM: false }),
    });
    const result = riskHolderName.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('Visa and JCB');
    expect(result.remediation).toContain('hasHolderName: true');
  });
});
