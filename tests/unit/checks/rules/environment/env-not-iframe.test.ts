import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeCapturedCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const environmentNotIframe = requireCheck(ALL_CHECKS, 'env-not-iframe');

function topRedirectPayload(
  isParentSameOrigin: boolean | undefined
): ReturnType<typeof makeScanPayload> {
  return makeScanPayload({
    page: makeCheckoutPage({
      checkoutInIframe: true,
      ...(isParentSameOrigin !== undefined && { isParentSameOrigin }),
      observedConfig: {
        captured: makeCapturedCheckoutConfig({ redirectFromTopWhenInIframe: true }),
      },
    }),
  });
}

describe('env-not-iframe', () => {
  it('passes when page is not inside iframe', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInIframe: false }),
    });
    expect(environmentNotIframe.run(payload).severity).toBe('pass');
  });

  it('warns when page is inside iframe with actionable redirect guidance', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ checkoutInIframe: true }),
    });
    const result = environmentNotIframe.run(payload);
    expect(result).toMatchObject({ severity: 'warn', certainty: 'suspected' });
    expect(result.detail).toContain('redirect');
    expect(result.detail).toContain('different domain');
    expect(result.remediation).toContain('redirectFromTopWhenInIframe');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/web-best-practices/#avoid-iframe-elements'
    );
  });

  it('requests manual review when redirectFromTopWhenInIframe is enabled in a same-origin frame', () => {
    const result = environmentNotIframe.run(topRedirectPayload(true));
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('allow-top-navigation');
  });

  it('warns that redirectFromTopWhenInIframe has no effect in a cross-origin frame', () => {
    const result = environmentNotIframe.run(topRedirectPayload(false));
    expect(result).toMatchObject({ severity: 'warn', certainty: 'confirmed' });
    expect(result.title).toContain('no effect');
  });

  it('says when the frame origin could not be compared', () => {
    const result = environmentNotIframe.run(topRedirectPayload(undefined));
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('The Inspector cannot tell which applies');
  });

  it('still warns when redirectFromTopWhenInIframe is explicitly disabled', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        checkoutInIframe: true,
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ redirectFromTopWhenInIframe: false }),
        },
      }),
    });
    expect(environmentNotIframe.run(payload).severity).toBe('warn');
  });
});
