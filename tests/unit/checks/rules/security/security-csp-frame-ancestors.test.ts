import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspFrameAncestors = requireCheck(ALL_CHECKS, 'security-csp-frame-ancestors');

describe('security-csp-frame-ancestors', () => {
  it('passes when frame-ancestors directive is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "frame-ancestors 'self'"),
      ]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each(['*', 'https:', 'http:', 'https://*'])(
    'warns when frame-ancestors %s lets any site frame checkout, even with X-Frame-Options',
    (source) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([
          makeHeader('content-security-policy', `frame-ancestors ${source}`),
          makeHeader('x-frame-options', 'DENY'),
        ]),
      });
      const result = cspFrameAncestors.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.title).toBe('CSP frame-ancestors allows framing by any site.');
    }
  );

  it('passes when any enforced policy restricts frame-ancestors', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          'frame-ancestors *, frame-ancestors https://shop.example'
        ),
      ]),
    });
    expect(cspFrameAncestors.run(payload).title).toBe('CSP frame-ancestors directive is set.');
  });

  it('passes when X-Frame-Options header is set', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', 'SAMEORIGIN')]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each(['deny', ' SameOrigin '])('accepts the X-Frame-Options value %j', (value) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', value)]),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe('pass');
  });

  it.each([
    [['SAMEORIGIN, SAMEORIGIN'], 'pass'],
    [['DENY', 'deny'], 'pass'],
    [['DENY, SAMEORIGIN'], 'notice'],
    [['SAMEORIGIN', 'DENY'], 'notice'],
  ])('reads repeated X-Frame-Options %j as Chromium does', (values, severity) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders(
        values.map((value) => makeHeader('x-frame-options', value))
      ),
    });
    expect(cspFrameAncestors.run(payload).severity).toBe(severity);
  });

  it.each(['ALLOW-FROM https://partner.example', 'allowall', ''])(
    'warns when X-Frame-Options is %j, which browsers do not enforce',
    (value) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-frame-options', value)]),
      });
      expect(cspFrameAncestors.run(payload).severity).toBe('notice');
    }
  );

  it('warns when neither frame-ancestors nor X-Frame-Options present', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    const result = cspFrameAncestors.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.detail).toContain('clickjacking');
    expect(result.detail).not.toContain('PCI');
  });

  it('warns when no headers at all', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspFrameAncestors.run(payload).severity).toBe('notice');
  });
});
