import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeVersionInfo } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const versionDetected = requireCheck(ALL_CHECKS, 'version-detected');

describe('version-detected', () => {
  it('returns info when version is detected', () => {
    const payload = makeScanPayload({ versionInfo: makeVersionInfo({ detected: '5.67.0' }) });
    expect(versionDetected.run(payload).severity).toBe('info');
  });

  it('reports which signal established the version', () => {
    const fromBundle = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '6.20.0', source: 'bundle' }),
    });
    const fromMetadata = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '6.20.0', source: 'metadata' }),
    });

    expect(versionDetected.run(fromBundle).detail).toContain('same-origin bundle');
    expect(versionDetected.run(fromMetadata).detail).toContain('AdyenWebMetadata');
  });

  it('asks for manual verification when version cannot be detected', () => {
    const payload = makeScanPayload({ versionInfo: makeVersionInfo({ detected: null }) });
    expect(versionDetected.run(payload)).toMatchObject({ severity: 'notice', impact: 'manual' });
  });
});
