import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const xContentType = requireCheck(ALL_CHECKS, 'security-x-content-type');

describe('security-x-content-type', () => {
  it('passes when nosniff is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-content-type-options', 'nosniff')]),
    });
    expect(xContentType.run(payload).severity).toBe('pass');
  });

  it.each([
    ['nosniff, nosniff', 'pass'],
    ['NoSniff , other', 'pass'],
    ['other, nosniff', 'notice'],
  ])('reads only the first value of a repeated %j, as Chromium does', (value, severity) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-content-type-options', value)]),
    });
    expect(xContentType.run(payload).severity).toBe(severity);
  });

  it('reads a header sent twice like the combined value', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('X-Content-Type-Options', 'nosniff'),
        makeHeader('x-content-type-options', 'nosniff'),
      ]),
    });
    expect(xContentType.run(payload).severity).toBe('pass');
  });

  it('returns notice with impact detail when nosniff is missing', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([]),
    });
    const result = xContentType.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.detail).toContain('MIME-sniff');
  });
});
