import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeRequest,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const environmentRegionMismatch = requireCheck(ALL_CHECKS, 'env-region-mismatch');

function regionlessLiveCdn(environment: string): ReturnType<typeof makeAdyenPayload> {
  return makeAdyenPayload(
    {},
    { environment },
    {
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
        ),
      ],
    }
  );
}

describe('env-region-mismatch', () => {
  it('skips when only the test CDN was requested', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-us' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentRegionMismatch.run(payload).severity).toBe('skip');
  });

  it('reads the regionless live CDN as EU', () => {
    const result = environmentRegionMismatch.run(regionlessLiveCdn('live-us'));
    expect(result).toMatchObject({ severity: 'warn', impact: 'low' });
    expect(result.title).toBe('CDN region (EU) does not match configured region (US).');
    expect(result.detail).toContain('data-residency');
    expect(environmentRegionMismatch.run(regionlessLiveCdn('live')).severity).toBe('pass');
  });

  it('passes when CDN region matches configured region', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-us' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentRegionMismatch.run(payload).severity).toBe('pass');
  });

  it('warns when CDN region mismatches configured region', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-apse' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    const result = environmentRegionMismatch.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('CDN region (US) does not match configured region (APSE).');
  });

  it('warns when bare live config resolves to EU and regional CDN differs', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    const result = environmentRegionMismatch.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe('CDN region (US) does not match configured region (EU).');
  });

  describe('region edge cases', () => {
    it('skips the region comparison when only the CDN shows a region', () => {
      const payload = makeScanPayload({
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      });

      const result = environmentRegionMismatch.run(payload);
      expect(result.severity).toBe('skip');
      expect(result.detail).toBe('Configured region unknown.');
    });
  });
});
