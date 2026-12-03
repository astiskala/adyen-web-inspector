import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const apiKeyExposed = requireCheck(ALL_CHECKS, 'security-api-key-exposed');

describe('security-api-key-exposed', () => {
  it('passes when no API key is detected', () => {
    const payload = makeScanPayload();
    const result = apiKeyExposed.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.title).toBe(
      'No Adyen API key pattern found in inline scripts or captured checkout configuration.'
    );
    expect(result.detail).toContain('External script files are not scanned');
    expect(result.category).toBe('security');
  });

  it('fails when API key is detected in frontend code', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ apiKeyDetected: true }),
    });
    const result = apiKeyExposed.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.title).toContain('API key detected');
    expect(result.detail).toContain('credential leak');
    expect(result.remediation).toContain('Remove the API key');
    expect(result.docsUrl).toBe('https://docs.adyen.com/development-resources/api-credentials');
  });

  it('passes when apiKeyDetected is undefined', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage(),
    });
    expect(apiKeyExposed.run(payload).severity).toBe('pass');
  });

  it('passes when apiKeyDetected is false', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ apiKeyDetected: false }),
    });
    expect(apiKeyExposed.run(payload).severity).toBe('pass');
  });
});
