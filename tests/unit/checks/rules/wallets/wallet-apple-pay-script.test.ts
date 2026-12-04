import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { CheckResult, WalletFrameEvidence } from '../../../../../src/shared/types';
import {
  makeCheckoutPage,
  makeScanPayload,
  makeVersionInfo,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const scriptCheck = requireCheck(ALL_CHECKS, 'wallet-apple-pay-script');

function frame(evidence: Partial<WalletFrameEvidence> = {}): WalletFrameEvidence {
  return { methods: ['applepay'], hostname: 'shop.example.com', embedded: false, ...evidence };
}

function check(walletFrames: readonly WalletFrameEvidence[], detected = '6.31.0'): CheckResult {
  return scriptCheck.run(
    makeScanPayload({
      page: makeCheckoutPage({ walletFrames }),
      versionInfo: makeVersionInfo({ detected }),
    })
  );
}

describe('wallet-apple-pay-script', () => {
  it('skips where Apple Pay is not observed, even when another frame blocked the script', () => {
    const result = check([frame({ methods: ['googlepay'], applePayScript: 'blocked' })]);
    expect(result).toMatchObject({ severity: 'skip' });
    expect(result.unverified).toBeUndefined();
  });

  it.each([
    ['blocked', 'fail', 'Apple Pay script is blocked by CSP.'],
    ['failed', 'notice', 'Apple Pay script did not load in Chrome.'],
    ['loaded', 'pass', 'Apple Pay script loaded.'],
  ] as const)('reports a %s Apple Pay script', (applePayScript, severity, title) => {
    expect(check([frame({ applePayScript })])).toMatchObject({ severity, title });
  });

  it('reports the worst result of several Apple Pay frames', () => {
    const loaded = frame({ applePayScript: 'loaded' });
    expect(check([loaded, frame({ applePayScript: 'failed' })]).severity).toBe('notice');
    expect(
      check([loaded, frame({ applePayScript: 'failed' }), frame({ applePayScript: 'blocked' })])
        .severity
    ).toBe('fail');
  });

  it('is not verified when a frame shows no load result, unless the version never loads the script', () => {
    const frames = [frame({ applePayScript: 'loaded' }), frame()];
    expect(check(frames)).toMatchObject({ severity: 'skip', unverified: true });
    expect(check(frames, 'unreadable')).toMatchObject({ severity: 'skip', unverified: true });
    const before = check(frames, '6.9.2');
    expect(before).toMatchObject({
      severity: 'skip',
      detail: 'Adyen Web loads the Apple Pay script from 6.10.0.',
    });
    expect(before.unverified).toBeUndefined();
  });
});
