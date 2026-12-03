import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const iframeReferrerPolicy = requireCheck(ALL_CHECKS, 'security-iframe-referrerpolicy');

describe('security-iframe-referrerpolicy', () => {
  it('returns info when no Adyen iframes are present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [{ src: 'https://example.com/embedded-content' }],
      }),
    });
    expect(iframeReferrerPolicy.run(payload).severity).toBe('info');
  });

  it('passes when all Adyen iframes have referrerpolicy', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [
          {
            src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/iframe.html',
            referrerpolicy: 'origin',
          },
          {
            src: 'https://checkout-live.adyenpayments.com/checkout',
            referrerpolicy: 'strict-origin-when-cross-origin',
          },
        ],
      }),
    });
    expect(iframeReferrerPolicy.run(payload).severity).toBe('pass');
  });

  it('returns info when an Adyen iframe is missing referrerpolicy', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [
          {
            src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/iframe.html',
          },
        ],
      }),
    });
    const result = iframeReferrerPolicy.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('missing referrerpolicy');
  });
});
