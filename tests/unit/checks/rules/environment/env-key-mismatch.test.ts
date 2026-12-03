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
  it.each([
    ['test_XXXX', 'live', 'fail'],
    ['live_XXXX', 'test', 'fail'],
    ['live_XXXX', 'live-us', 'pass'],
    ['test_XXXX', 'test', 'pass'],
  ])('compares %s with the configured environment %s', (clientKey, environment, severity) => {
    // Adyen Web throws on a mismatch before it makes any request, so there is no traffic.
    const result = environmentKeyMismatch.run(makeAdyenPayload({}, { clientKey, environment }));
    expect(result.severity).toBe(severity);
  });

  it('says that Adyen Web does not initialize on a mismatch', () => {
    const result = environmentKeyMismatch.run(
      makeAdyenPayload({}, { clientKey: 'test_XXXX', environment: 'live' })
    );
    expect(result.title).toBe(
      'Client key prefix (test) does not match the configured environment (live).'
    );
    expect(result.detail).toContain('does not initialize');
  });

  it('prefers the configured environment over observed requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX', environment: 'test' },
      { capturedRequests: [makeRequest('https://checkout-live.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
  });

  it('passes when test key matches test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX', environment: undefined },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
  });

  it('fails when live key used with test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX', environment: undefined },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload)).toMatchObject({
      severity: 'fail',
      observed: 'Client key prefix live; Adyen API traffic test',
    });
  });

  it('fails when test key used with live requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX', environment: undefined },
      { capturedRequests: [makeRequest('https://checkout-live.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when test key used with live adyenpayments requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX', environment: undefined },
      { capturedRequests: [makeRequest('https://checkout-live-us.adyenpayments.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('skips when no client key', () => {
    const payload = makeAdyenPayload({}, { clientKey: undefined });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });

  it('skips without a configured environment or captured requests', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'test_XXXX', environment: undefined });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });

  describe('component configuration fallback', () => {
    it('env-key-mismatch resolves clientKey from component configuration', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            component: makeCheckoutConfig({
              clientKey: 'test_COMPONENT',
              environment: undefined,
            }),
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
        { clientKey, environment: undefined },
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
