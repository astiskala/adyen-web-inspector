import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const xssProtection = requireCheck(ALL_CHECKS, 'security-xss-protection');

describe('security-xss-protection', () => {
  it('passes when header is disabled', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-xss-protection', '0')]),
    });
    expect(xssProtection.run(payload).severity).toBe('pass');
  });

  it('returns notice when header is enabled', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('x-xss-protection', '1; mode=block')]),
    });
    const result = xssProtection.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.detail).toContain('Legacy X-XSS-Protection');
  });
});
