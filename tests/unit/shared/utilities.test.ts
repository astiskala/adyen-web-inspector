import { describe, expect, it } from 'vitest';
import { describeError, isScanResult } from '../../../src/shared/utilities';
import { makeScanResult } from '../../fixtures/makeScanPayload';

describe('isScanResult', () => {
  it('requires SDK support on stored results so older snapshots cannot bypass the gate', () => {
    const result = makeScanResult();
    expect(isScanResult(result)).toBe(true);
    expect(isScanResult({ ...result, sdkSupport: undefined })).toBe(false);
  });
});

describe('describeError', () => {
  it.each([
    [new Error('Extension context invalidated.'), 'Extension context invalidated.'],
    ['Tab was closed', 'Tab was closed'],
    [{ code: 42 }, '[object Object]'],
    [undefined, '[object Undefined]'],
    [null, '[object Null]'],
  ])('describes %o as %s', (error, description) => {
    expect(describeError(error)).toBe(description);
  });
});
