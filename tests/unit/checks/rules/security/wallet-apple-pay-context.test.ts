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

const CHECKS = ALL_CHECKS.filter(({ id }) => id === 'wallet-apple-pay-context');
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

describe('wallet-apple-pay-context', () => {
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
    expect(result).toMatchObject({ severity: 'skip' });
  });

  it('fails in an insecure context', () => {
    expect(check(withActiveWallets({ secureContext: false })).severity).toBe('fail');
  });

  it('asks for Safari verification when Chrome denies payment in an embedded Apple Pay frame', () => {
    const result = check(
      makePageExtract(),
      withActiveWallets({ secureContext: true, paymentAllowed: false })
    );
    expect(result).toMatchObject({
      severity: 'notice',
      title: 'Verify payment permission for Apple Pay.',
    });
  });

  it('does not make a Safari judgement from the top-level payment policy', () => {
    expect(check(withActiveWallets({ secureContext: true, paymentAllowed: false })).severity).toBe(
      'pass'
    );
  });

  it('does not treat missing secure-context evidence as an all-clear or a failure', () => {
    expect(check(withActiveWallets({})).severity).toBe('notice');
    expect(check(withActiveWallets({ secureContext: true })).severity).toBe('pass');
  });

  it('passes whatever the Google Pay script reports', () => {
    expect(
      check(
        withActiveWallets({ secureContext: true, paymentAllowed: true, googlePayScript: 'blocked' })
      ).severity
    ).toBe('pass');
  });

  it('labels an iframe with no readable hostname without echoing its content', () => {
    const result = check(makePageExtract(), {
      ...withActiveWallets({ secureContext: false }),
      pageUrl: '<invalid>',
    });
    expect(result.detail).toBe('The checkout iframe is not a secure context in Chrome.');
  });
});
