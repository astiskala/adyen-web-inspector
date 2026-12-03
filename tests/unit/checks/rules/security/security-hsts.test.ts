import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeHeader,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const hsts = requireCheck(ALL_CHECKS, 'security-hsts');

describe('security-hsts', () => {
  it('skips on non-live environment', () => {
    const payload = makeScanPayload(); // default is test
    expect(hsts.run(payload).severity).toBe('skip');
  });

  it('returns notice with impact detail when missing on live', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live' });
    const result = hsts.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.detail).toContain('downgraded to HTTP');
  });

  it('passes when present on live', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX', environment: 'live' },
      {
        documentHeaders: makeDocumentHeaders([
          makeHeader('strict-transport-security', 'max-age=31536000'),
        ]),
      }
    );
    expect(hsts.run(payload).severity).toBe('pass');
  });

  it('returns notice when missing on India live', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live-in' });
    expect(hsts.run(payload).severity).toBe('notice');
  });

  it('passes when present on India live', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX', environment: 'live-in' },
      {
        documentHeaders: makeDocumentHeaders([
          makeHeader('strict-transport-security', 'max-age=31536000'),
        ]),
      }
    );
    expect(hsts.run(payload).severity).toBe('pass');
  });

  describe('response header edge cases', () => {
    it('skips HSTS on live when the document headers are unavailable', () => {
      const payload = makeAdyenPayload(
        {},
        { clientKey: 'live_XXXX', environment: 'live' },
        { documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }
      );

      expect(hsts.run(payload).severity).toBe('skip');
    });
  });
});
