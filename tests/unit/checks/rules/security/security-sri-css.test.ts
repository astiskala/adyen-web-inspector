import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sriCss = requireCheck(ALL_CHECKS, 'security-sri-css');

describe('security-sri-css', () => {
  it('returns warn when Adyen CDN stylesheet is missing SRI', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        links: [
          {
            rel: 'stylesheet',
            href: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.css',
          },
        ],
      }),
    });
    const result = sriCss.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('Without SRI');
  });

  describe('SRI CSS', () => {
    it('returns skip when no Adyen stylesheets are present', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          links: [{ rel: 'stylesheet', href: 'https://example.com/app.css' }],
        }),
      });
      expect(sriCss.run(payload).severity).toBe('skip');
    });

    it('returns pass when Adyen CDN stylesheet has SRI attributes', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          links: [
            {
              rel: 'stylesheet',
              href: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.css',
              integrity: 'sha384-ABC',
              crossorigin: 'anonymous',
            },
          ],
        }),
      });
      expect(sriCss.run(payload).severity).toBe('pass');
    });
  });
});
