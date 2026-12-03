import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const riskNotDisabled = requireCheck(ALL_CHECKS, 'risk-module-not-disabled');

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
});
