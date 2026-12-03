import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { ScanPayload } from '../../../../../src/shared/types';
import {
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeCheckoutConfig,
  makeScanPayload,
  makeVersionInfo,
  makeCapturedConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const UPGRADE_DOCS_URL =
  'https://docs.adyen.com/online-payments/upgrade-your-integration/upgrade-to-web-v6';

function makeV6AdyenPayload(
  metaOverrides: Parameters<typeof makeAdyenPayload>[0] = {},
  configOverrides: Parameters<typeof makeAdyenPayload>[1] = {}
): ScanPayload {
  return makeAdyenPayload({ version: '6.31.0', ...metaOverrides }, configOverrides, {
    versionInfo: makeVersionInfo({ detected: '6.31.0' }),
  });
}

function noConfigPayload(): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({ observedConfig: {} }),
  });
}

function emptyConfigPayload(): ScanPayload {
  return makeScanPayload({
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedConfig({}) },
    }),
  });
}

describe('v6-deprecated-callbacks', () => {
  const check = requireCheck(ALL_CHECKS, 'v6-deprecated-callbacks');

  it('skips when no config is available', () => {
    const result = check.run(noConfigPayload());
    expect(result.severity).toBe('skip');
  });

  it('skips when config has no known properties or callbacks', () => {
    const result = check.run(emptyConfigPayload());
    expect(result.severity).toBe('skip');
  });

  it('passes when config has known fields but no deprecated callbacks', () => {
    const result = check.run(makeV6AdyenPayload());
    expect(result.severity).toBe('pass');
  });

  it('warns when onValid is present', () => {
    const result = check.run(makeV6AdyenPayload({}, { onValid: 'checkout' }));
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('onValid');
    expect(result.detail).toContain('no longer used');
    expect(result.docsUrl).toBe(UPGRADE_DOCS_URL);
  });

  it('warns when onOrderCreated is present', () => {
    const result = check.run(makeV6AdyenPayload({}, { onOrderCreated: 'checkout' }));
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('onOrderCreated');
    expect(result.detail).toContain('onOrderUpdated');
  });

  it('warns when onShippingChange is present', () => {
    const result = check.run(makeV6AdyenPayload({}, { onShippingChange: 'component' }));
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('onShippingChange');
    expect(result.detail).toContain('onShippingAddressChange');
    expect(result.detail).toContain('onShippingOptionsChange');
  });

  it('warns when onShopperDetails is present', () => {
    const result = check.run(makeV6AdyenPayload({}, { onShopperDetails: 'component' }));
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('onShopperDetails');
    expect(result.detail).toContain('onAuthorized');
  });

  it('reports multiple deprecated callbacks in one warning', () => {
    const result = check.run(
      makeV6AdyenPayload({}, { onValid: 'checkout', onOrderCreated: 'checkout' })
    );
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('handlers');
    expect(result.title).toContain('onValid');
    expect(result.title).toContain('onOrderCreated');
  });

  it('uses singular "handler" for a single finding', () => {
    const result = check.run(makeV6AdyenPayload({}, { onValid: 'checkout' }));
    expect(result.title).toContain('handler');
    expect(result.title).not.toContain('handlers');
  });

  it('detects deprecated callbacks in component configuration', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '6.31.0' }),
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata(),
        observedConfig: {
          component: makeCheckoutConfig({ onShopperDetails: 'component' }),
        },
      }),
    });
    const result = check.run(payload);
    expect(result.severity).toBe('warn');
  });
});
