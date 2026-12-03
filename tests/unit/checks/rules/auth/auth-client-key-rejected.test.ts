import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeRequest } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

describe('auth-client-key-rejected', () => {
  const authKeyRejected = requireCheck(ALL_CHECKS, 'auth-client-key-rejected');

  const sessionsUrl =
    'https://checkoutshopper-test.adyen.com/checkoutshopper/v1/sessions/CS123/setup?clientKey=test_SECRETVALUE';

  it('skips when no Adyen client-side responses were captured', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.0.0/adyen.js'
        ),
        makeRequest(sessionsUrl, { statusCode: 0 }),
      ],
    });
    expect(authKeyRejected.run(payload)).toMatchObject({ severity: 'skip', unverified: true });
  });

  it('passes without claiming acceptance when no response was a 401 or 403', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(sessionsUrl, { type: 'other' }),
        makeRequest('https://checkoutanalytics-live-us.adyen.com/checkoutanalytics/v3/analytics', {
          statusCode: 204,
        }),
        makeRequest(sessionsUrl, { type: 'other', statusCode: 500 }),
      ],
    });
    expect(authKeyRejected.run(payload)).toMatchObject({
      severity: 'pass',
      title: 'No HTTP 401 or 403 from Adyen client-side endpoints in the observed responses.',
    });
  });

  it('fails on 401 or 403 responses and reports only the rejecting origins', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(sessionsUrl, { statusCode: 401 }),
        makeRequest(sessionsUrl, { statusCode: 401 }),
        makeRequest(
          'https://checkoutanalytics-test.adyen.com/checkoutanalytics/v3/analytics?clientKey=test_SECRETVALUE',
          {
            statusCode: 403,
          }
        ),
        makeRequest('https://merchant.example/api/payments', { statusCode: 401 }),
      ],
    });
    const result = authKeyRejected.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.observed).toBe(
      'HTTP 401 from https://checkoutshopper-test.adyen.com, HTTP 403 from https://checkoutanalytics-test.adyen.com'
    );
    expect(result.observed).not.toContain('SECRETVALUE');
    expect(result.observed).not.toContain('merchant.example');
    expect(result.detail).toContain('A 401 or 403 from these endpoints');
  });
});
