import { describe, expect, it } from 'vitest';
import { ALL_CHECKS, runChecks } from '../../../../../src/checks/index';
import { mergeFrames } from '../../../../../src/background/frame-merge';
import { calculateHealthScore } from '../../../../../src/shared/health';
import type {
  CheckResult,
  PageExtractResult,
  WalletBrowserEvidence,
} from '../../../../../src/shared/types';
import {
  makeCapturedConfig,
  makePageExtract,
  makeScanPayload,
} from '../../../../fixtures/makeScanPayload';

const CHECKS = ALL_CHECKS.filter(({ id }) => id === 'wallet-google-pay-context');
const WALLET_ANALYTICS = { sdk: {}, rendered: [], paymentMethods: ['paywithgoogle'] } as const;

function check(main: PageExtractResult, child?: PageExtractResult): CheckResult {
  const page = mergeFrames([
    { frameId: 0, result: main },
    { frameId: 1, result: child ?? null },
  ]);
  if (page === null) throw new Error('Missing checkout page');
  const [result] = runChecks(makeScanPayload({ page }), CHECKS).results;
  if (result === undefined) throw new Error('Missing check result');
  return result;
}

function withActiveWallets(walletBrowser: WalletBrowserEvidence): PageExtractResult {
  return makePageExtract({
    walletBrowser,
    walletComponents: ['applepay', 'googlepay'],
  });
}

describe('wallet-google-pay-context', () => {
  it('skips an unobserved wallet, even with an API method list and a blocked wallet library', () => {
    const result = check(
      makePageExtract({
        observedConfig: {
          captured: makeCapturedConfig({ offeredPaymentMethods: ['applepay', 'googlepay'] }),
        },
        walletBrowser: { secureContext: false, paymentAllowed: false, googlePayScript: 'blocked' },
      })
    );
    expect(result.severity).toBe('skip');
    expect(calculateHealthScore([result])).toEqual(calculateHealthScore([]));
  });

  it('does not confuse the top page or a different hostname with a wallet iframe', () => {
    const result = check(
      makePageExtract({
        walletBrowser: { secureContext: true, paymentAllowed: true, googlePayScript: 'blocked' },
      }),
      makePageExtract({
        analytics: WALLET_ANALYTICS,
        pageUrl: 'https://payments.example.com/frame?with=private-path',
        walletBrowser: { secureContext: true, paymentAllowed: false, googlePayScript: 'loaded' },
      })
    );
    expect(result).toMatchObject({
      severity: 'fail',
      detail:
        'The checkout iframe on payments.example.com does not have payment permission in Chrome.',
    });
  });

  it('fails in an insecure context', () => {
    expect(check(withActiveWallets({ secureContext: false })).severity).toBe('fail');
  });

  it('fails when Chrome denies payment permission, embedded or top-level', () => {
    const denied = withActiveWallets({ secureContext: true, paymentAllowed: false });
    expect(check(makePageExtract(), denied).severity).toBe('fail');
    expect(check(denied).severity).toBe('fail');
  });

  it('does not treat missing policy evidence as an all-clear or a failure', () => {
    expect(check(withActiveWallets({})).severity).toBe('notice');
    expect(check(withActiveWallets({ secureContext: true })).severity).toBe('notice');
  });

  it('passes whatever the Google Pay script reports', () => {
    expect(
      check(
        withActiveWallets({ secureContext: true, paymentAllowed: true, googlePayScript: 'blocked' })
      ).severity
    ).toBe('pass');
  });
});
