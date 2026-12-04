import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import type { CheckResult, DocumentHeaders } from '../../../../../src/shared/types';
import {
  makeCheckoutPage,
  makeDocumentHeaders,
  makeHeader,
  makeScanPayload,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const openerCheck = requireCheck(ALL_CHECKS, 'wallet-google-pay-opener-policy');

function served(policy?: string): DocumentHeaders {
  return makeDocumentHeaders(
    policy === undefined ? [] : [makeHeader('Cross-Origin-Opener-Policy', policy)]
  );
}

function check(
  documentHeaders: DocumentHeaders,
  page: Parameters<typeof makeCheckoutPage>[0] = {}
): CheckResult {
  return openerCheck.run(
    makeScanPayload({
      documentHeaders,
      page: makeCheckoutPage({
        walletFrames: [{ methods: ['googlepay'], hostname: 'shop.example.com', embedded: false }],
        ...page,
      }),
    })
  );
}

describe('wallet-google-pay-opener-policy', () => {
  it('skips where Google Pay is not observed', () => {
    const result = check(served('same-origin'), {
      walletFrames: [{ methods: ['applepay'], hostname: 'shop.example.com', embedded: false }],
    });
    expect(result).toMatchObject({ severity: 'skip' });
    expect(result.unverified).toBeUndefined();
  });

  it('is not verified for checkout in an iframe or without the page’s headers', () => {
    expect(check(served('same-origin'), { checkoutInIframe: true })).toMatchObject({
      severity: 'skip',
      unverified: true,
    });
    expect(check(UNAVAILABLE_DOCUMENT_HEADERS)).toMatchObject({
      severity: 'skip',
      unverified: true,
    });
  });

  it.each(['same-origin', ' Same-Origin ; report-to="coop"'])(
    'warns when the page is served with %j',
    (policy) => {
      expect(check(served(policy))).toMatchObject({
        severity: 'warn',
        impact: 'medium',
        certainty: 'confirmed',
        observed: `Cross-Origin-Opener-Policy: ${policy}`,
      });
    }
  );

  it.each([undefined, 'same-origin-allow-popups', 'unsafe-none', 'noopener-allow-popups'])(
    'passes when the page is served with %j',
    (policy) => {
      expect(check(served(policy)).severity).toBe('pass');
    }
  );
});
