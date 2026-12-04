import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type {
  ApplePayDomainEvidence,
  CheckResult,
  ScanPayload,
} from '../../../../../src/shared/types';
import { makeAdyenPayload } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const domainCheck = requireCheck(ALL_CHECKS, 'wallet-apple-pay-domain');
const LIVE = { clientKey: 'live_XXXX', environment: 'live' } as const;
const SERVED: ApplePayDomainEvidence = {
  hostname: 'pay.example.com',
  basis: 'the checkout iframe that runs Apple Pay',
  certificate: 'adyen',
  status: 'pass',
  message: 'Chrome read the association file and its bytes match the Adyen reference.',
};
const MISSING: ApplePayDomainEvidence = {
  ...SERVED,
  status: 'fail',
  message: 'Expected HTTP 200 at the exact URL, but the server returned HTTP 404.',
};

/**
A scan that observed Apple Pay in a checkout iframe, with the file check the Scan made, if any.
*/
function check(
  config: Parameters<typeof makeAdyenPayload>[1],
  applePayDomain?: ApplePayDomainEvidence
): CheckResult {
  const scanned = makeAdyenPayload({}, config);
  const payload: ScanPayload = {
    ...scanned,
    page: {
      ...scanned.page,
      walletFrames: [{ methods: ['applepay'], hostname: 'pay.example.com', embedded: true }],
    },
    ...(applePayDomain !== undefined && { applePayDomain }),
  };
  return domainCheck.run(payload);
}

describe('wallet-apple-pay-domain', () => {
  it('does not apply where the scan observed no Apple Pay, whatever was checked', () => {
    const result = domainCheck.run({ ...makeAdyenPayload({}, LIVE), applePayDomain: MISSING });
    expect(result).toMatchObject({ severity: 'skip' });
    expect(result.unverified).toBeUndefined();
  });

  it('does not apply to Adyen’s certificate outside live', () => {
    for (const result of [check({}, MISSING), check({}, SERVED), check({})]) {
      expect(result).toMatchObject({ severity: 'skip' });
      expect(result.unverified).toBeUndefined();
    }
  });

  it('is not verified on live without a hostname to check or a readable file', () => {
    expect(check(LIVE)).toMatchObject({
      severity: 'skip',
      unverified: true,
      detail: 'The scan found no public hostname for Apple Pay to check.',
    });
    const unread = check(LIVE, {
      ...SERVED,
      status: 'inconclusive',
      message: 'The server returned HTTP 503. Try again later.',
    });
    expect(unread).toMatchObject({ severity: 'skip', unverified: true });
    expect(unread.detail).toBe(
      'The server returned HTTP 503. Try again later. The scan checked pay.example.com, taken from the checkout iframe that runs Apple Pay.'
    );
  });

  it('passes on live when the file is served, and says what that does not show', () => {
    const result = check(LIVE, SERVED);
    expect(result).toMatchObject({
      severity: 'pass',
      title: 'Apple Pay domain association file is served on pay.example.com.',
    });
    expect(result.detail).toContain('its bytes match the Adyen reference');
    expect(result.detail).toContain('cannot see whether that hostname is registered');
  });

  it('warns on live, as a suspicion, when the file is not served as required', () => {
    expect(check(LIVE, MISSING)).toMatchObject({
      severity: 'warn',
      impact: 'medium',
      certainty: 'suspected',
      title: 'Apple Pay domain association file check failed on pay.example.com.',
      observed: 'Expected HTTP 200 at the exact URL, but the server returned HTTP 404.',
    });
  });

  it('applies in every environment once Apple Pay validates the merchant with its own certificate', () => {
    const own = { applePayValidatesMerchant: true } as const;
    expect(check(own, { ...MISSING, certificate: 'own' }).severity).toBe('warn');
    expect(check(own, { ...SERVED, certificate: 'own' }).severity).toBe('pass');
    expect(check(own)).toMatchObject({ severity: 'skip', unverified: true });
  });
});
