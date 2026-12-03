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

const CHECKS = ALL_CHECKS.filter(({ id }) => id === 'wallet-google-pay-script');
const WALLET_ANALYTICS = { sdk: {}, rendered: [], paymentMethods: ['paywithgoogle'] } as const;
const PASSING = { secureContext: true, paymentAllowed: true } as const;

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

describe('wallet-google-pay-script', () => {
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
    expect(result).toMatchObject({ severity: 'pass' });
  });

  it('does not infer a script failure from an insecure context or missing evidence', () => {
    expect(check(withActiveWallets({ secureContext: false })).severity).toBe('skip');
    expect(check(withActiveWallets({})).severity).toBe('skip');
    expect(check(withActiveWallets({ secureContext: true, paymentAllowed: false })).severity).toBe(
      'skip'
    );
  });

  it.each([
    ['blocked', 'fail', 'Google Pay script is blocked by CSP.'],
    ['failed', 'notice', 'Google Pay script did not load in Chrome.'],
    ['loaded', 'pass', 'Google Pay script loaded.'],
  ] as const)(
    'reports a %s Google Pay script only where Google Pay is observed',
    (googlePayScript, severity, title) => {
      expect(check(withActiveWallets({ ...PASSING, googlePayScript }))).toMatchObject({
        severity,
        title,
      });
    }
  );
});
