import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeRequest,
  makeCapturedCheckoutConfig,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const securityHttps = requireCheck(ALL_CHECKS, 'security-https');

describe('security-https', () => {
  it('passes when live env is served over https', () => {
    const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live' });
    const result = securityHttps.run(payload);
    expect(result.severity).toBe('pass');
    expect(result.category).toBe('security');
  });

  it('fails when live env is served over http', () => {
    const page = makeCheckoutPage({
      pageProtocol: 'http:',
      pageUrl: 'http://example.com',
      observedConfig: {
        captured: makeCapturedCheckoutConfig({ clientKey: 'live_XXXX', environment: 'live' }),
      },
      adyenMetadata: makeAdyenMetadata(),
    });
    expect(securityHttps.run(makeScanPayload({ page }))).toMatchObject({
      severity: 'fail',
      observed: 'Page protocol "http:"',
    });
  });

  it('fails when India live environment is served over http', () => {
    const page = makeCheckoutPage({
      pageProtocol: 'http:',
      observedConfig: {
        captured: makeCapturedCheckoutConfig({
          environment: 'live-in',
          clientKey: 'live_XXXX',
        }),
      },
    });
    expect(securityHttps.run(makeScanPayload({ page })).severity).toBe('fail');
  });

  it('passes when India live environment is served over https', () => {
    const payload = makeAdyenPayload({}, { environment: 'live-in', clientKey: 'live_XXXX' });
    expect(securityHttps.run(payload).severity).toBe('pass');
  });

  it('skips when test environment', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ pageProtocol: 'http:', pageUrl: 'http://example.com' }),
    });
    expect(securityHttps.run(payload).severity).toBe('skip');
  });

  it('skips when only live CDN traffic (no config env signal)', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ pageProtocol: 'http:', pageUrl: 'http://example.com' }),
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
        ),
      ],
    });
    expect(securityHttps.run(payload).severity).toBe('skip');
  });
});
