import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeCheckoutPage,
  makeRequest,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const environmentCdnMismatch = requireCheck(ALL_CHECKS, 'env-cdn-mismatch');

describe('env-cdn-mismatch', () => {
  it.each([
    { label: 'no captured requests', capturedRequests: [] },
    {
      label: 'only CDN payment logos',
      capturedRequests: [
        makeRequest(
          'https://checkoutshopper-test.cdn.adyen.com/checkoutshopper/images/logos/ideal.svg',
          {
            type: 'other',
          }
        ),
      ],
    },
  ])('skips with $label', ({ capturedRequests }) => {
    const payload = makeAdyenPayload({}, { environment: 'live' }, { capturedRequests });
    expect(environmentCdnMismatch.run(payload)).toMatchObject({
      severity: 'skip',
      detail: 'No Adyen-hosted SDK scripts or stylesheets detected.',
    });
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
    expect(environmentCdnMismatch.run(payload)).toMatchObject({
      severity: 'fail',
      observed: 'Assets from the Adyen live CDN; checkout configured for test',
    });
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

  describe('India live environments', () => {
    it.each(['live', 'live-in', 'live-us'])(
      'accepts a %s CDN with live-in configuration',
      (cdn) => {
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
      }
    );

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
});
