import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeAnalytics,
  makeCheckoutPage,
  makeScanPayload,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sdkErrors = requireCheck(ALL_CHECKS, 'sdk-errors');

describe('sdk-errors', () => {
  it('passes when Adyen Web reported no error, and says what the scan can see', () => {
    for (const analytics of [null, makeAnalytics()]) {
      const result = sdkErrors.run(makeScanPayload({ analytics }));
      expect(result).toMatchObject({ severity: 'pass' });
      expect(result.detail).toContain('does not read the console');
    }
  });

  it('warns with the one error Adyen Web threw', () => {
    const page = makeCheckoutPage({
      thrownErrors: [{ name: 'IMPLEMENTATION_ERROR', message: 'GooglePay - Missing merchantId' }],
    });
    expect(sdkErrors.run(makeScanPayload({ page }))).toMatchObject({
      severity: 'warn',
      certainty: 'confirmed',
      title: 'Adyen Web reported an error.',
      observed: 'IMPLEMENTATION_ERROR: GooglePay - Missing merchantId',
    });
  });

  it('lists thrown errors, then the errors and abandoned script downloads of its analytics', () => {
    const page = makeCheckoutPage({
      thrownErrors: [{ name: 'NETWORK_ERROR', message: 'Invalid session' }],
    });
    const analytics = makeAnalytics(
      {},
      {
        errors: [
          { component: 'applepay', type: 'ApiError', code: '422' },
          {
            component: 'googlepay',
            type: 'sdkDownloadAborted',
            message: 'https://pay.google.com/gp/p/js/pay.js',
          },
        ],
      }
    );
    expect(sdkErrors.run(makeScanPayload({ page, analytics }))).toMatchObject({
      severity: 'warn',
      title: 'Adyen Web reported 3 errors.',
      observed:
        'NETWORK_ERROR: Invalid session; applepay: ApiError 422; googlepay: sdkDownloadAborted (https://pay.google.com/gp/p/js/pay.js)',
    });
  });
});
