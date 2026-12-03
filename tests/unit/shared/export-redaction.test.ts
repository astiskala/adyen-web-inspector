import { describe, expect, it } from 'vitest';
import { redactScanResult } from '../../../src/shared/export-redaction';
import type { ScanResult } from '../../../src/shared/types';
import {
  makeAnalytics,
  makeCapturedConfig,
  makeCheckoutPage,
  makeRequest,
  makeScanPayload,
  makeScanResult,
} from '../../fixtures/makeScanPayload';

const CLIENT_KEY = 'test_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
const PAGE_URL =
  'https://merchant.example/checkout?redirectResult=X6XtfGC3&email=jane.doe%40example.com#order-42';

const CAPTURED = makeCapturedConfig(
  {
    clientKey: CLIENT_KEY,
    environment: 'test',
    onSubmit: 'checkout',
    onSubmitSources: ['async onSubmit(state) { await fetch("/internal/pay"); }'],
    beforeSubmitSources: ['beforeSubmit(data) { return data; }'],
  },
  true
);
const OBSERVED_CONFIG = {
  captured: CAPTURED,
  inferred: {
    'adyen-request': { clientKey: 'pub.v2.short' },
    'page-json': { clientKey: 'k_short1' },
  },
} as const;

function makeSensitiveResult(): ScanResult {
  return makeScanResult({
    pageUrl: PAGE_URL,
    checks: [
      {
        id: 'auth-client-key-rejected',
        category: 'auth',
        severity: 'fail',
        title: 'Adyen rejected client-side requests from this page.',
        observed: `HTTP 401 from https://checkoutshopper-test.adyen.com/v1/sessions?clientKey=${CLIENT_KEY}.`,
        detail: `See (https://merchant.example/help?ticket=42), then check ${CLIENT_KEY}.`,
      },
    ],
    payload: makeScanPayload({
      pageUrl: PAGE_URL,
      page: makeCheckoutPage({
        pageUrl: PAGE_URL,
        scripts: [{ src: 'https://cdn.merchant.example/app.js?build=7&build=8' }],
        iframes: [
          {
            name: 'dfIframe',
            src: `https://checkoutshopper-test.adyen.com/${CLIENT_KEY}/dfp.html`,
          },
        ],
        observedConfig: OBSERVED_CONFIG,
      }),
      capturedRequests: [makeRequest(PAGE_URL, { type: 'main_frame' })],
      analytics: makeAnalytics({ sessionId: 'CS1A2B3C4D5E6F7A8B' }),
    }),
  });
}

describe('redactScanResult', () => {
  const redacted = redactScanResult(makeSensitiveResult());
  const text = JSON.stringify(redacted);

  it('masks URL query values and fragments, keeping the keys', () => {
    const expected = 'https://merchant.example/checkout?redirectResult=…&email=…#…';

    expect(redacted.pageUrl).toBe(expected);
    expect(redacted.payload.pageUrl).toBe(expected);
    expect(redacted.payload.page.pageUrl).toBe(expected);
    expect(redacted.payload.capturedRequests[0]?.url).toBe(expected);
    expect(redacted.payload.page.scripts[0]?.src).toBe(
      'https://cdn.merchant.example/app.js?build=…'
    );
    expect(text).not.toContain('jane.doe');
    expect(text).not.toContain('X6XtfGC3');
    expect(text).not.toContain('order-42');
  });

  it('masks the client key and session ID wherever they appear', () => {
    const [check] = redacted.checks;

    expect(text).not.toContain(CLIENT_KEY);
    expect(text).not.toContain('CS1A2B3C4D5E6F7A8B');
    expect(redacted.payload.analytics?.sdk.sessionId).toBe('…7A8B');
    expect(redacted.payload.page.iframes[0]?.src).toBe(
      'https://checkoutshopper-test.adyen.com/test_…2345/dfp.html'
    );
    expect(check?.observed).toBe(
      'HTTP 401 from https://checkoutshopper-test.adyen.com/v1/sessions?clientKey=….'
    );
    expect(check?.detail).toBe(
      'See (https://merchant.example/help?ticket=…), then check test_…2345.'
    );
    expect(text).toContain('"clientKey":"…hort"');
    // A short key keeps only its prefix, because its last characters would be most of it.
    expect(text).toContain('"clientKey":"k_…"');
    // The environment a key belongs to is stored under the same name and is not a secret.
    expect(redacted.attributes.environment.clientKey).toBe('test');
  });

  it('leaves out captured callback source and keeps everything else', () => {
    expect(text).not.toContain('/internal/pay');
    expect(text).not.toContain('beforeSubmit(data)');
    expect(text).toContain('"onSubmit":"checkout"');
    expect(text).toContain('"environment":"test"');
    expect(redacted.checks[0]).toMatchObject({ id: 'auth-client-key-rejected', severity: 'fail' });
    expect(redacted.scannedAt).toBe(makeSensitiveResult().scannedAt);
    expect(redacted.payload.tabId).toBe(1);
    expect(redacted.payload.analytics?.rendered).toEqual([]);
  });

  it("keeps a check's documentation link whole, because its rule wrote it", () => {
    const guide =
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#add';
    const result = redactScanResult(
      makeScanResult({
        checks: [
          {
            id: 'callback-on-error',
            category: 'callbacks',
            severity: 'warn',
            title: 'onError callback is missing.',
            detail: 'Reported for https://merchant.example/pay?order=42#step.',
            docsUrl: guide,
          },
          { id: 'sdk-flavor', category: 'sdk-identity', severity: 'info', title: 'Drop-in.' },
        ],
      })
    );

    expect(result.checks[0]?.docsUrl).toBe(guide);
    expect(result.checks[0]?.detail).toBe('Reported for https://merchant.example/pay?order=…#….');
    expect(result.checks[1]).not.toHaveProperty('docsUrl');
  });

  it('keeps text that only looks like a URL', () => {
    const result = redactScanResult(
      makeScanResult({
        pageUrl: 'http://[bad',
        checks: [
          {
            id: 'sdk-flavor',
            category: 'sdk-identity',
            severity: 'info',
            title: 'Integration flavor: Drop-in.',
            detail: 'Loaded from https://cdn.example/sdk.js.',
          },
        ],
      })
    );

    expect(result.pageUrl).toBe('http://[bad');
    expect(result.checks[0]?.detail).toBe('Loaded from https://cdn.example/sdk.js.');
  });
});
