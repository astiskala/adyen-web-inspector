import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspFrameSource = requireCheck(ALL_CHECKS, 'security-csp-frame-src');

describe('security-csp-frame-src', () => {
  it('passes when frame-src wildcard is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('content-security-policy', 'frame-src *')]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('passes when frame-src allows all HTTPS origins', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'frame-src https:'),
      ]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('warns when frame-src is restrictive', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "frame-src 'self' https://*.adyen.com"),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('break 3D Secure authentication');
    expect(result.detail).not.toContain('PCI');
  });

  it('warns that a restrictive inherited default-src blocks issuer iframes', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self' https://*.adyen.com"),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result).toMatchObject({ severity: 'warn', impact: 'high' });
    expect(result.title).toBe('CSP frame-src can be too restrictive for 3D Secure issuer iframes.');
    expect(result.detail).toContain('inherit a default-src');
  });

  it('gives a low-impact notice that frame-src is not explicit when default-src allows HTTPS', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', 'default-src https:'),
      ]),
    });
    const result = cspFrameSource.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.title).toBe('CSP frame-src/child-src is not explicitly set.');
  });

  it('warns that frame-src is not explicit when the policy has no fetch fallback', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "script-src 'self'"),
      ]),
    });
    expect(cspFrameSource.run(payload).title).toBe(
      'CSP frame-src/child-src is not explicitly set.'
    );
  });

  it('passes when child-src allows HTTPS iframes', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; child-src https:"),
      ]),
    });
    expect(cspFrameSource.run(payload).severity).toBe('pass');
  });

  it('returns skip when no CSP present', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspFrameSource.run(payload).severity).toBe('skip');
  });

  it('returns skip when response headers could not be captured', () => {
    const payload = makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS });
    expect(cspFrameSource.run(payload).severity).toBe('skip');
  });
});
