import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { CheckResult, WalletFrameEvidence } from '../../../../../src/shared/types';
import { makeCheckoutPage, makeScanPayload } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspCheck = requireCheck(ALL_CHECKS, 'wallet-csp-blocked');

function check(...walletFrames: Partial<WalletFrameEvidence>[]): CheckResult {
  const frames = walletFrames.map((frame) => ({
    methods: ['googlepay'] as const,
    hostname: 'shop.example.com',
    embedded: false,
    ...frame,
  }));
  return cspCheck.run(makeScanPayload({ page: makeCheckoutPage({ walletFrames: frames }) }));
}

describe('wallet-csp-blocked', () => {
  it('skips where no wallet is observed', () => {
    const result = cspCheck.run(makeScanPayload());
    expect(result).toMatchObject({ severity: 'skip' });
    expect(result.unverified).toBeUndefined();
  });

  it('passes without a block, and leaves a blocked script to the script checks', () => {
    expect(check({}).severity).toBe('pass');
    expect(
      check({ cspBlocks: [{ method: 'googlepay', directive: 'script-src-elem' }] }).severity
    ).toBe('pass');
  });

  it('ignores a block for a wallet the frame does not run', () => {
    expect(check({ cspBlocks: [{ method: 'applepay', directive: 'frame-src' }] }).severity).toBe(
      'pass'
    );
  });

  it('fails with each directive that blocked a wallet request, once', () => {
    const blocked = { method: 'googlepay', directive: 'frame-src' } as const;
    const result = check(
      { cspBlocks: [blocked, { method: 'googlepay', directive: 'connect-src' }] },
      { embedded: true, cspBlocks: [blocked] },
      { methods: ['applepay'], cspBlocks: [{ method: 'applepay', directive: 'frame-src' }] }
    );
    expect(result).toMatchObject({
      severity: 'fail',
      observed: 'Google Pay: frame-src; Google Pay: connect-src; Apple Pay: frame-src',
    });
  });
});
