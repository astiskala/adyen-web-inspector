import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type {
  CheckoutAnalytics,
  CheckResult,
  WalletFrameEvidence,
} from '../../../../../src/shared/types';
import {
  makeAnalytics,
  makeCheckoutPage,
  makeScanPayload,
  makeVersionInfo,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const buttonCheck = requireCheck(ALL_CHECKS, 'wallet-button-shown');
const BOTH = ['applepay', 'googlepay'] as const;

function check(
  frame: Partial<WalletFrameEvidence>,
  analytics: CheckoutAnalytics | null = null,
  detected = '6.31.0'
): CheckResult {
  const walletFrames = [{ methods: BOTH, hostname: 'shop.example.com', embedded: false, ...frame }];
  return buttonCheck.run(
    makeScanPayload({
      page: makeCheckoutPage({ walletFrames }),
      analytics,
      versionInfo: makeVersionInfo({ detected }),
    })
  );
}

describe('wallet-button-shown', () => {
  it('skips where no wallet is observed', () => {
    const result = buttonCheck.run(makeScanPayload());
    expect(result).toMatchObject({ severity: 'skip' });
    expect(result.unverified).toBeUndefined();
  });

  it('passes when every observed wallet is in the DOM or Adyen Web reported rendering it', () => {
    expect(check({ shown: BOTH }).severity).toBe('pass');
    const rendered = makeAnalytics(
      {},
      { rendered: [{ type: 'paywithgoogle', showPayButton: true }] }
    );
    expect(check({ shown: ['applepay'] }, rendered).severity).toBe('pass');
  });

  it('reports a created wallet that is not shown, without grading it', () => {
    expect(check({ shown: ['googlepay'] })).toMatchObject({
      severity: 'info',
      title: 'Apple Pay was created but is not shown in the page.',
      detail: expect.stringContaining('Apple Pay: the scan observed no reason.') as unknown,
    });
    expect(check({}).title).toBe(
      'Apple Pay and Google Pay was created but is not shown in the page.'
    );
  });

  it('adds what Adyen Web reported and what its version explains', () => {
    const analytics = makeAnalytics(
      {},
      {
        unavailable: ['applepay', 'paywithgoogle'],
        errors: [
          { component: 'googlepay', type: 'sdkDownloadAborted' },
          { component: 'applepay', type: 'ApiError', code: '422' },
          { component: 'scheme', type: 'ThreeDS2', code: '700' },
        ],
      }
    );
    const { detail } = check({}, analytics, '6.9.0');
    expect(detail).toContain(
      'Apple Pay: Drop-in reported that it did not render it; Adyen Web reported ApiError 422; Adyen Web before 6.10.0 offers Apple Pay in Safari only.'
    );
    expect(detail).toContain(
      'Google Pay: Drop-in reported that it did not render it; Adyen Web reported sdkDownloadAborted.'
    );
  });
});
