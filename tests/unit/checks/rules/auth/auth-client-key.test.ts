import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeCheckoutConfig,
  makeCapturedCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const authClientKey = requireCheck(ALL_CHECKS, 'auth-client-key');

describe('auth-client-key', () => {
  it('passes when a valid test_ client key is present', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'test_LONGVALID123' });
    expect(authClientKey.run(payload).severity).toBe('pass');
  });

  it('passes when a valid live_ client key is present', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'live_LONGVALID123' });
    expect(authClientKey.run(payload).severity).toBe('pass');
  });

  it('warns when an origin key (pub.v2.) is used', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'pub.v2.ABCDE' });
    expect(authClientKey.run(payload).severity).toBe('warn');
  });

  it('skips (no client key) when no client key is configured', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ clientKey: undefined }),
        },
      }),
    });
    expect(authClientKey.run(payload).severity).toBe('skip');
  });

  it('skips when no checkout config present', () => {
    const payload = makeScanPayload();
    expect(authClientKey.run(payload).severity).toBe('skip');
  });

  describe('component configuration fallback', () => {
    it('auth-client-key resolves from component configuration', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            component: makeCheckoutConfig({ clientKey: 'test_COMPONENT' }),
          },
        }),
      });
      expect(authClientKey.run(payload).severity).toBe('pass');
    });
  });
});
