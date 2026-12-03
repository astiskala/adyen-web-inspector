import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeRequest,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const environmentRegion = requireCheck(ALL_CHECKS, 'env-region');

describe('env-region', () => {
  it('skips region check in test environment', () => {
    const payload = makeAdyenPayload({}, { environment: 'test' });
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.title).toContain('skipped');
  });

  it('returns info in live environment', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      { capturedRequests: [makeRequest('https://checkout-live.adyenpayments.com/v71/sessions')] }
    );
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Region: EU.');
    expect(result.detail).toContain('environment option in checkout configuration');
  });

  it('uses checkout config region when environment includes live region suffix', () => {
    const payload = makeAdyenPayload({}, { environment: 'live-us' });
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Region: US.');
    expect(result.detail).toContain('environment option in checkout configuration');
  });

  describe('region edge cases', () => {
    it('explains a region read from network traffic', () => {
      const payload = makeScanPayload({
        capturedRequests: [makeRequest('https://checkout-live-au.adyenpayments.com/v71/sessions')],
      });

      const result = environmentRegion.run(payload);
      expect(result).toMatchObject({ severity: 'info', title: 'Region: AU.' });
      expect(result.detail).toContain('request hostnames');
    });
  });
});
