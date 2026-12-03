import { describe, expect, it } from 'vitest';
import { ALL_CHECKS, runChecks } from '../../../src/checks/index';
import { mergeFrames } from '../../../src/background/frame-merge';
import { calculateHealthScore } from '../../../src/shared/health';
import type {
  CheckResult,
  PageExtractResult,
  WalletBrowserEvidence,
} from '../../../src/shared/types';
import {
  makeCapturedConfig,
  makePageExtract,
  makeScanPayload,
} from '../../fixtures/makeScanPayload';

const WALLET_CHECKS = ALL_CHECKS.filter(({ id }) => id.startsWith('wallet-'));
const WALLET_ANALYTICS = { sdk: {}, rendered: [], paymentMethods: ['paywithgoogle'] } as const;
const PASSING = { secureContext: true, paymentAllowed: true } as const;

function checks(main: PageExtractResult, child?: PageExtractResult): CheckResult[] {
  const page = mergeFrames([
    { frameId: 0, result: main },
    { frameId: 1, result: child ?? null },
  ]);
  if (page === null) throw new Error('Missing checkout page');
  return runChecks(makeScanPayload({ page }), WALLET_CHECKS).results;
}

function withActiveWallets(walletBrowser: WalletBrowserEvidence): PageExtractResult {
  return makePageExtract({
    walletBrowser,
    walletComponents: ['applepay', 'googlepay'],
  });
}

describe('browser-visible wallet checks', () => {
  it('skips unobserved wallets, even with an API method list and a blocked wallet library', () => {
    const results = checks(
      makePageExtract({
        observedConfig: {
          captured: makeCapturedConfig({ offeredPaymentMethods: ['applepay', 'googlepay'] }),
        },
        walletBrowser: { secureContext: false, paymentAllowed: false, googlePayScript: 'blocked' },
      })
    );
    expect(results.map(({ severity }) => severity)).toEqual(['skip', 'skip', 'skip']);
    expect(calculateHealthScore(results)).toEqual(calculateHealthScore([]));
  });

  it('does not confuse the top page or a different hostname with a wallet iframe', () => {
    const results = checks(
      makePageExtract({
        walletBrowser: { secureContext: true, paymentAllowed: true, googlePayScript: 'blocked' },
      }),
      makePageExtract({
        analytics: WALLET_ANALYTICS,
        pageUrl: 'https://payments.example.com/frame?with=private-path',
        walletBrowser: { secureContext: true, paymentAllowed: false, googlePayScript: 'loaded' },
      })
    );
    expect(results).toMatchObject([
      { severity: 'skip' },
      {
        severity: 'fail',
        detail:
          'The checkout iframe on payments.example.com does not have payment permission in Chrome.',
      },
      { severity: 'pass' },
    ]);
  });

  it('finds an insecure context for both observed wallets without inferring a script failure', () => {
    expect(
      checks(withActiveWallets({ secureContext: false })).map(({ severity }) => severity)
    ).toEqual(['fail', 'fail', 'skip']);
  });

  it('asks for Safari verification when Chrome denies payment in an embedded Apple Pay frame', () => {
    const results = checks(
      makePageExtract(),
      withActiveWallets({ secureContext: true, paymentAllowed: false })
    );
    expect(results).toMatchObject([
      { severity: 'notice', title: 'Verify payment permission for Apple Pay' },
      { severity: 'fail' },
      { severity: 'skip' },
    ]);
  });

  it('does not make a Safari judgement from the top-level payment policy', () => {
    expect(
      checks(withActiveWallets({ secureContext: true, paymentAllowed: false })).map(
        ({ severity }) => severity
      )
    ).toEqual(['pass', 'fail', 'skip']);
  });

  it('does not treat missing policy evidence as an all-clear or a failure', () => {
    expect(checks(withActiveWallets({})).map(({ severity }) => severity)).toEqual([
      'notice',
      'notice',
      'skip',
    ]);
    expect(
      checks(withActiveWallets({ secureContext: true })).map(({ severity }) => severity)
    ).toEqual(['pass', 'notice', 'skip']);
  });

  it.each([
    ['blocked', 'fail', 'Google Pay script is blocked by CSP'],
    ['failed', 'notice', 'Google Pay script did not load in Chrome'],
    ['loaded', 'pass', 'Google Pay script loaded'],
  ] as const)(
    'reports a %s Google Pay script only where Google Pay is observed',
    (googlePayScript, severity, title) => {
      expect(checks(withActiveWallets({ ...PASSING, googlePayScript }))).toMatchObject([
        { severity: 'pass' },
        { severity: 'pass' },
        { severity, title },
      ]);
    }
  );

  it('labels an iframe with no readable hostname without echoing its content', () => {
    const results = checks(makePageExtract(), {
      ...withActiveWallets({ secureContext: false }),
      pageUrl: '<invalid>',
    });
    expect(results[0]?.detail).toBe('The checkout iframe is not a secure context in Chrome.');
  });
});
