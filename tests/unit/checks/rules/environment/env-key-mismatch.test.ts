import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const environmentKeyMismatch = requireCheck(ALL_CHECKS, 'env-key-mismatch');

describe('env-key-mismatch', () => {
  it('passes when test key matches test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
  });

  it('fails when live key used with test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when test key used with live requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-live.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when test key used with live adyenpayments requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-live-us.adyenpayments.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('skips when no client key', () => {
    const payload = makeAdyenPayload({}, { clientKey: undefined });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });

  it('skips when no captured requests', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'test_XXXX' });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });

  describe('component configuration fallback', () => {
    it('env-key-mismatch resolves clientKey from component configuration', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            component: makeCheckoutConfig({ clientKey: 'test_COMPONENT' }),
          },
        }),
        capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')],
      });
      expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
    });
  });

  describe('India live environments', () => {
    it.each([
      ['live_XXXX', 'pass'],
      ['test_XXXX', 'fail'],
    ])('checks %s against India live API', (clientKey, severity) => {
      const payload = makeAdyenPayload(
        {},
        { clientKey },
        {
          capturedRequests: [
            makeRequest('https://checkout-live-in.adyenpayments.com/v71/sessions'),
          ],
        }
      );
      expect(environmentKeyMismatch.run(payload).severity).toBe(severity);
    });
  });
});
