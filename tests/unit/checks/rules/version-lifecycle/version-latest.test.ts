import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeVersionInfo } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const versionLatest = requireCheck(ALL_CHECKS, 'version-latest');

describe('version-latest', () => {
  const scannedAt = '2026-09-28T12:00:00.000Z';

  it('returns pass when on latest version', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '5.68.0', latest: '5.68.0' }),
    });
    expect(versionLatest.run(payload).severity).toBe('pass');
  });

  it('returns notice when behind on patch version', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '5.68.1', latest: '5.68.3' }),
    });
    expect(versionLatest.run(payload).severity).toBe('notice');
  });

  it('returns warn when behind on minor version', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '5.67.5', latest: '5.68.0' }),
    });
    const result = versionLatest.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.docsUrl).toBe('https://docs.adyen.com/online-payments/upgrade-your-integration/');
  });

  it('returns warn when significantly behind', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '5.60.0', latest: '5.68.0' }),
    });
    expect(versionLatest.run(payload).severity).toBe('warn');
  });

  it('returns skip when detected version unknown', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: null, latest: '5.68.0' }),
    });
    expect(versionLatest.run(payload).severity).toBe('skip');
  });

  it('returns skip when latest is unknown', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: '5.67.0', latest: null }),
    });
    expect(versionLatest.run(payload).severity).toBe('skip');
  });

  it('returns skip when a version string cannot be parsed', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: 'next', latest: '6.45.2' }),
    });
    expect(versionLatest.run(payload).severity).toBe('skip');
  });

  it('returns a low-impact notice for minor drift on a release younger than 6 months', () => {
    const payload = makeScanPayload({
      scannedAt,
      versionInfo: makeVersionInfo({
        detected: '6.40.0',
        latest: '6.45.2',
        detectedReleasedAt: '2026-04-15T09:00:00.000Z',
      }),
    });
    const result = versionLatest.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toContain('released within the last 6 months');
  });

  it('warns when the detected release is older than 6 months, even for patch drift', () => {
    const payload = makeScanPayload({
      scannedAt,
      versionInfo: makeVersionInfo({
        detected: '6.45.1',
        latest: '6.45.2',
        detectedReleasedAt: '2026-03-01T09:00:00.000Z',
      }),
    });
    const result = versionLatest.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toBe(
      'Version 6.45.1 was released on 2026-03-01, more than 6 months ago (latest: 6.45.2).'
    );
  });

  it('treats a release exactly 6 months old as recent', () => {
    const payload = makeScanPayload({
      scannedAt,
      versionInfo: makeVersionInfo({
        detected: '6.40.0',
        latest: '6.45.2',
        detectedReleasedAt: '2026-03-28T12:00:00.000Z',
      }),
    });
    expect(versionLatest.run(payload).severity).toBe('notice');
  });

  it('falls back to version drift when the release date is invalid', () => {
    const payload = makeScanPayload({
      scannedAt,
      versionInfo: makeVersionInfo({
        detected: '6.40.0',
        latest: '6.45.2',
        detectedReleasedAt: 'not-a-date',
      }),
    });
    expect(versionLatest.run(payload).title).toBe(
      'Version 6.40.0 is behind latest minor version (6.45.2).'
    );
  });

  it('warns on major drift for a recent release', () => {
    const payload = makeScanPayload({
      scannedAt,
      versionInfo: makeVersionInfo({
        detected: '6.45.2',
        latest: '7.0.0',
        detectedReleasedAt: '2026-09-01T00:00:00.000Z',
      }),
    });
    expect(versionLatest.run(payload).title).toContain('behind latest major version');
  });
});
