import { describe, it, expect } from 'vitest';
import { ENVIRONMENT_CHECKS } from '../../../src/background/checks/environment';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
  makeCheckoutConfig,
  makeCapturedCheckoutConfig,
} from '../../fixtures/makeScanPayload';
import { requireCheck } from './requireCheck';

const environmentRegion = requireCheck(ENVIRONMENT_CHECKS, 'env-region');
const environmentCdnMismatch = requireCheck(ENVIRONMENT_CHECKS, 'env-cdn-mismatch');
const environmentKeyMismatch = requireCheck(ENVIRONMENT_CHECKS, 'env-key-mismatch');
const environmentNotIframe = requireCheck(ENVIRONMENT_CHECKS, 'env-not-iframe');
const environmentRegionMismatch = requireCheck(ENVIRONMENT_CHECKS, 'env-region-mismatch');

describe('env-region', () => {
  it('skips region check in test environment', () => {
    const payload = makeAdyenPayload({}, { environment: 'test' });
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.title).toContain('skipped');
  });

  it('returns info in live environment', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      { capturedRequests: [makeRequest('https://checkout-live.adyenpayments.com/v71/sessions')] }
    );
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Region: EU.');
    expect(result.detail).toContain('checkoutConfig.environment');
  });

  it('uses checkout config region when environment includes live region suffix', () => {
    const payload = makeAdyenPayload({}, { environment: 'live-us' });
    const result = environmentRegion.run(payload);
    expect(result.severity).toBe('info');
    expect(result.title).toContain('Region: US.');
    expect(result.detail).toContain('checkoutConfig.environment');
  });
});

describe('env-cdn-mismatch', () => {
  it('skips when no CDN requests are present', () => {
    const payload = makeAdyenPayload({}, { environment: 'live' });
    expect(environmentCdnMismatch.run(payload).severity).toBe('skip');
  });

  it('skips when CDN env is detected but no configured environment', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: {} }),
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
        ),
      ],
    });
    expect(environmentCdnMismatch.run(payload).severity).toBe('skip');
  });

  it('passes when CDN live matches configured live', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('pass');
  });

  it('passes when CDN test matches configured test', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'test' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('pass');
  });

  it('fails when CDN is live but configured environment is test', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'test' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when CDN is test but configured environment is live', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('fail');
  });

  it('passes when live region CDN matches configured live', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-us' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('pass');
  });
});

describe('env-key-mismatch', () => {
  it('passes when test key matches test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
  });

  it('fails when live key used with test requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when test key used with live requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-live.adyen.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('fails when test key used with live adyenpayments requests', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_XXXX' },
      { capturedRequests: [makeRequest('https://checkout-live-us.adyenpayments.com/v71/sessions')] }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe('fail');
  });

  it('skips when no client key', () => {
    const payload = makeAdyenPayload({}, { clientKey: undefined });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });

  it('skips when no captured requests', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'test_XXXX' });
    expect(environmentKeyMismatch.run(payload).severity).toBe('skip');
  });
});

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
    expect(result.severity).toBe('warn');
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
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('no effect');
  });

  it('says when the frame origin could not be compared', () => {
    const result = environmentNotIframe.run(topRedirectPayload(undefined));
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('could not tell');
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

function regionlessLiveCdn(environment: string): ReturnType<typeof makeAdyenPayload> {
  return makeAdyenPayload(
    {},
    { environment },
    {
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
        ),
      ],
    }
  );
}

describe('env-region-mismatch', () => {
  it('skips when only the test CDN was requested', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-us' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentRegionMismatch.run(payload).severity).toBe('skip');
  });

  it('reads the regionless live CDN as EU', () => {
    const result = environmentRegionMismatch.run(regionlessLiveCdn('live-us'));
    expect(result).toMatchObject({ severity: 'warn', impact: 'low' });
    expect(result.title).toContain('EU vs US');
    expect(result.detail).toContain('data-residency');
    expect(environmentRegionMismatch.run(regionlessLiveCdn('live')).severity).toBe('pass');
  });

  it('passes when CDN region matches configured region', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-us' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentRegionMismatch.run(payload).severity).toBe('pass');
  });

  it('warns when CDN region mismatches configured region', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-apse' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    const result = environmentRegionMismatch.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('US vs APSE');
  });

  it('warns when bare live config resolves to EU and regional CDN differs', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    const result = environmentRegionMismatch.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('US vs EU');
  });
});

describe('component configuration fallback', () => {
  it('env-key-mismatch resolves clientKey from component configuration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          component: makeCheckoutConfig({ clientKey: 'test_COMPONENT' }),
        },
      }),
      capturedRequests: [makeRequest('https://checkout-test.adyen.com/v71/sessions')],
    });
    expect(environmentKeyMismatch.run(payload).severity).toBe('pass');
  });
});

describe('region edge cases', () => {
  it('skips the region comparison when only the CDN shows a region', () => {
    const payload = makeScanPayload({
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-live-us.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
        ),
      ],
    });

    const result = environmentRegionMismatch.run(payload);
    expect(result.severity).toBe('skip');
    expect(result.detail).toBe('Configured region unknown.');
  });

  it('explains a region read from network traffic', () => {
    const payload = makeScanPayload({
      capturedRequests: [makeRequest('https://checkout-live-au.adyenpayments.com/v71/sessions')],
    });

    const result = environmentRegion.run(payload);
    expect(result).toMatchObject({ severity: 'info', title: 'Region: AU.' });
    expect(result.detail).toContain('request hostnames');
  });
});

describe('India live environments', () => {
  it.each(['live', 'live-in', 'live-us'])('accepts a %s CDN with live-in configuration', (cdn) => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live-in' },
      {
        capturedRequests: [
          makeRequest(
            `https://checkoutshopper-${cdn}.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js`
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('pass');
  });

  it.each([
    ['live_XXXX', 'pass'],
    ['test_XXXX', 'fail'],
  ])('checks %s against India live API', (clientKey, severity) => {
    const payload = makeAdyenPayload(
      {},
      { clientKey },
      {
        capturedRequests: [makeRequest('https://checkout-live-in.adyenpayments.com/v71/sessions')],
      }
    );
    expect(environmentKeyMismatch.run(payload).severity).toBe(severity);
  });

  it('accepts an India CDN with EU live configuration', () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live' },
      {
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live-in.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      }
    );
    expect(environmentCdnMismatch.run(payload).severity).toBe('pass');
  });
});
