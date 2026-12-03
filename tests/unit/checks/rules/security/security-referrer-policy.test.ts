import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const referrerPolicy = requireCheck(ALL_CHECKS, 'security-referrer-policy');

function referrerPolicyOf(...values: string[]): string {
  const headers = values.map((value) => makeHeader('Referrer-Policy', value));
  return referrerPolicy.run(makeScanPayload({ documentHeaders: makeDocumentHeaders(headers) }))
    .severity;
}

describe('security-referrer-policy', () => {
  it('passes when strict policy is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('referrer-policy', 'strict-origin-when-cross-origin'),
      ]),
    });
    expect(referrerPolicy.run(payload).severity).toBe('pass');
  });

  it('returns notice when header is missing', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    const result = referrerPolicy.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.detail).toContain('referrer policy');
  });

  it('applies the last valid token across a Referrer-Policy sent twice', () => {
    expect(referrerPolicyOf('unsafe-url', 'strict-origin')).toBe('pass');
    expect(referrerPolicyOf('no-referrer', 'unsafe-url')).toBe('notice');
  });

  it('passes when same-origin is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('Referrer-Policy', 'same-origin')]),
    });
    expect(referrerPolicy.run(payload).severity).toBe('pass');
  });

  describe('response header edge cases', () => {
    it.each([
      ['an empty Referrer-Policy as not set', '', 'Referrer-Policy header is not set.'],
      [
        'a permissive Referrer-Policy by value',
        'unsafe-url',
        'Referrer-Policy is "unsafe-url". Consider using the recommended value.',
      ],
      [
        'a fallback list whose last understood token is permissive',
        'strict-origin-when-cross-origin, unsafe-url',
        'Referrer-Policy is "strict-origin-when-cross-origin, unsafe-url". Consider using the recommended value.',
      ],
    ])('reports %s', (_label, value, title) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('referrer-policy', value)]),
      });

      expect(referrerPolicy.run(payload)).toMatchObject({ severity: 'notice', title });
    });

    it.each([
      'Strict-Origin-When-Cross-Origin',
      'strict-origin',
      'unsafe-url, no-referrer',
      'no-referrer, future-policy',
    ])('accepts the Referrer-Policy %j the browser applies as strict', (value) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('referrer-policy', value)]),
      });

      expect(referrerPolicy.run(payload).severity).toBe('pass');
    });
  });
});
