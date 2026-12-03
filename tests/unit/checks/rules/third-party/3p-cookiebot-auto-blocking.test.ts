import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cookiebotAutoBlocking = requireCheck(ALL_CHECKS, '3p-cookiebot-auto-blocking');

describe('3p-cookiebot-auto-blocking', () => {
  const autoScript = { src: 'https://consent.cookiebot.com/uc.js', blockingMode: 'auto' };

  it('warns for Cookiebot EU with Custom Card secured fields and no Adyen card markup', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [
          {
            src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/securedfields/test_X/5.5.0/securedFields.html',
          },
        ],
        scripts: [{ src: 'https://consent.cookiebot.eu/uc.js', blockingMode: ' AUTO ' }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('warn');
  });

  it('ignores an invalid script URL', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [{ src: 'bad URL', blockingMode: 'auto' }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('warns when Cookiebot automatic blocking could affect Card fields', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasCardDOM: true, scripts: [autoScript] }),
    });
    const result = cookiebotAutoBlocking.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('card fields');
    expect(result.remediation).toContain('data-blockingmode="auto"');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/web-best-practices/#prevent-cookiebot-from-blocking-card-fields'
    );
  });

  it('warns when Drop-in is present before a card is selected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasDropinDOM: true, scripts: [autoScript] }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('warn');
  });

  it('skips when neither Card nor Drop-in is mounted', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { version: '6.31.0' }, scripts: [autoScript] }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('skip');
  });

  it('passes for Cookiebot without automatic blocking', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [{ src: autoScript.src }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('passes for a script on an unrelated host even when configured to block automatically', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [
          { src: 'https://consent.cookiebot.com.evil.example/uc.js', blockingMode: 'auto' },
        ],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('passes when no scripts are present', () => {
    const payload = makeScanPayload({ page: makeCheckoutPage({ hasDropinDOM: true }) });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });
});
