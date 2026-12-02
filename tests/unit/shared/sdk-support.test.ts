import { describe, expect, it } from 'vitest';
import { readSdkSupport } from '../../../src/shared/sdk-support';
import type { VersionInfo } from '../../../src/shared/types';

describe('readSdkSupport', () => {
  it.each(['metadata', 'analytics', 'script-url', 'request-url'] as const)(
    'trusts %s versions, even when legacy API evidence conflicts',
    (source) => {
      for (const version of ['6.0.0', '6.40.1', '7.0.0']) {
        expect(
          readSdkSupport({ detected: version, source, latest: null }, { legacyCheckoutApi: true })
        ).toEqual({ status: 'supported', version });
      }
      expect(readSdkSupport({ detected: '5.72.0', source, latest: null }, {})).toEqual({
        status: 'unsupported',
        version: '5.72.0',
      });
    }
  );

  it.each([
    { detected: null, latest: null },
    { detected: '5.72.0', latest: null },
    { detected: '6.40.1', latest: null },
    { detected: 'invalid', source: 'metadata', latest: null },
    { detected: '5.2.1', source: 'bundle', latest: null },
    { detected: '6.40.1', source: 'bundle', latest: null },
  ] satisfies VersionInfo[])('leaves unreliable version evidence unknown: %j', (version) => {
    expect(readSdkSupport(version, {})).toEqual({ status: 'unknown' });
    expect(readSdkSupport(version, { legacyCheckoutApi: true })).toEqual({
      status: 'unsupported',
      version: null,
    });
  });
});
