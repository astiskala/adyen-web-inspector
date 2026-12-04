/**
Integration tests for the scan pipeline.

These tests exercise the full cross-module flow.
ScanPayload → ALL_CHECKS → health score → standard compliance.

Unlike unit tests (which test individual checks in isolation), these verify
that modules compose correctly and produce coherent end-to-end results.
*/

import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../src/checks/index';
import { assessScan } from '../../src/background/scan-assessment';
import type { ScanPayload, ScanResult } from '../../src/shared/types';
import {
  makeAdyenPayload,
  makeAnalytics,
  makeHeader,
  makeRequest,
  makeScanPayload,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeVersionInfo,
  makeCapturedCheckoutConfig,
  makeDocumentHeaders,
} from '../fixtures/makeScanPayload';

async function runPipeline(payload: ScanPayload): Promise<{
  checks: ScanResult['checks'];
  health: ScanResult['health'];
  compliance: ScanResult['standardCompliance'];
}> {
  const result = await assessScan(
    {
      tabId: payload.tabId,
      page: payload.page,
      traffic: {
        documentHeaders: payload.documentHeaders,
        capturedRequests: payload.capturedRequests,
        analytics: payload.analytics,
      },
      latestVersion: payload.versionInfo.latest,
      scannedAt: payload.scannedAt,
    },
    async () => null,
    async () => ({ status: 'unavailable' })
  );
  return { checks: result.checks, health: result.health, compliance: result.standardCompliance };
}

describe('Scan pipeline integration', () => {
  it('runs all registered checks against a payload', async () => {
    const payload = makeAdyenPayload();
    const { checks } = await runPipeline(payload);

    expect(checks).toHaveLength(ALL_CHECKS.length);
    for (const result of checks) {
      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('severity');
      expect(result).toHaveProperty('category');
      expect(result).toHaveProperty('title');
    }
  });

  it('produces valid health score structure', async () => {
    const payload = makeAdyenPayload();
    const { health } = await runPipeline(payload);

    expect(health.score).toBeGreaterThanOrEqual(0);
    expect(health.score).toBeLessThanOrEqual(100);
    expect(health.passing + health.failing + health.warnings).toBe(health.total);
    expect(['excellent', 'incomplete', 'issues', 'critical']).toContain(health.tier);
  });

  it('produces valid standard compliance structure', async () => {
    const payload = makeAdyenPayload();
    const { compliance } = await runPipeline(payload);

    expect(['met', 'not-met', 'not-applicable', 'unknown']).toContain(compliance.status);
    expect(Array.isArray(compliance.reasons)).toBe(true);
  });

  it('every check ID is unique', async () => {
    const payload = makeAdyenPayload();
    const { checks } = await runPipeline(payload);
    const ids = checks.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every check severity is a known value', async () => {
    const payload = makeAdyenPayload();
    const { checks } = await runPipeline(payload);
    const validSeverities = new Set(['pass', 'warn', 'fail', 'notice', 'info', 'skip']);
    for (const result of checks) {
      expect(validSeverities.has(result.severity)).toBe(true);
    }
  });
});

function makeGoodPayload(): ScanPayload {
  const cspValue =
    "default-src 'self'; " +
    "script-src 'self' https://checkoutshopper-live.adyen.com; " +
    'frame-src https://checkoutshopper-live.adyen.com; ' +
    "frame-ancestors 'self'; " +
    'report-uri /csp-report';

  return makeScanPayload({
    pageUrl: 'https://merchant.com/checkout',
    page: makeCheckoutPage({
      adyenMetadata: makeAdyenMetadata({
        version: '6.30.0',
        bundleType: 'esm',
        variants: ['dropin'],
      }),
      observedConfig: {
        captured: makeCapturedCheckoutConfig({
          clientKey: 'live_ABCDEFGHIJK',
          environment: 'live',
          locale: 'en-US',
          countryCode: 'US',
          onPaymentCompleted: 'checkout',
          onPaymentFailed: 'checkout',
          onError: 'checkout',
          hasSession: true,
        }),
      },
      hasDropinDOM: true,
      pageUrl: 'https://merchant.com/checkout',
      pageProtocol: 'https:',
      scripts: [
        {
          src: 'https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/6.30.0/adyen.js',
          integrity: 'sha384-abc123',
          crossorigin: 'anonymous',
        },
      ],
      links: [
        {
          href: 'https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/6.30.0/adyen.css',
          rel: 'stylesheet',
          integrity: 'sha384-def456',
          crossorigin: 'anonymous',
        },
      ],
      iframes: [{ name: 'dfIframe' }],
    }),
    documentHeaders: makeDocumentHeaders([
      makeHeader('content-security-policy', cspValue),
      makeHeader('strict-transport-security', 'max-age=31536000; includeSubDomains'),
      makeHeader('x-content-type-options', 'nosniff'),
      makeHeader('referrer-policy', 'strict-origin-when-cross-origin'),
    ]),
    capturedRequests: [
      makeRequest('https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/6.30.0/adyen.js', {
        type: 'script',
        statusCode: 200,
      }),
    ],
    versionInfo: makeVersionInfo({ detected: '6.30.0', latest: '6.30.0' }),
    analytics: makeAnalytics({ flavor: 'dropin', version: '6.30.0', buildType: 'esm' }),
  });
}

describe('Well-configured integration', () => {
  it('achieves high health score with well-configured setup', async () => {
    const { health } = await runPipeline(makeGoodPayload());

    expect(health.score).toBeGreaterThanOrEqual(70);
    expect(health.failing).toBe(0);
  });

  it('meets Standard Drop-in frontend criteria', async () => {
    const { compliance } = await runPipeline(makeGoodPayload());

    expect(compliance).toEqual({ status: 'met', reasons: [] });
  });
});

describe('Misconfigured integration', () => {
  it('produces failures for HTTP page on live environment', async () => {
    const payload = makeAdyenPayload(
      {},
      { environment: 'live', clientKey: 'live_ABCDEFGHIJK' },
      {
        pageUrl: 'http://insecure.example.com',
        page: makeCheckoutPage({
          pageUrl: 'http://insecure.example.com',
          pageProtocol: 'http:',
          adyenMetadata: makeAdyenMetadata(),
          observedConfig: {
            captured: makeCapturedCheckoutConfig({
              environment: 'live',
              clientKey: 'live_ABCDEFGHIJK',
            }),
          },
        }),
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js',
            {
              type: 'script',
              statusCode: 200,
            }
          ),
        ],
      }
    );

    const { checks, health } = await runPipeline(payload);
    const httpsCheck = checks.find((c) => c.id === 'security-https');
    expect(httpsCheck?.severity).toBe('fail');
    expect(health.tier).toBe('critical');
  });

  it('does not meet Standard Drop-in criteria for advanced Components', async () => {
    const payload = makeAdyenPayload(
      { variants: ['card'] },
      { onSubmit: 'checkout', hasSession: false },
      {
        versionInfo: makeVersionInfo({ detected: '6.0.0', latest: '6.5.0' }),
        analytics: makeAnalytics({ flavor: 'components', version: '6.0.0' }),
      }
    );

    const { compliance } = await runPipeline(payload);
    expect(compliance.status).toBe('not-applicable');
    expect(compliance.reasons.length).toBeGreaterThan(0);
  });

  it('flags missing client key', async () => {
    const payload = makeAdyenPayload({}, { clientKey: undefined });

    const { checks } = await runPipeline(payload);
    const authCheck = checks.find((c) => c.id === 'auth-client-key');
    expect(authCheck).toBeDefined();
    expect(authCheck?.severity).not.toBe('pass');
  });

  it('flags environment/key mismatch (test key with live API requests)', async () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'test_ABCDEFGHIJK', environment: 'live' },
      {
        capturedRequests: [
          makeRequest('https://checkoutanalytics-live.adyen.com/checkoutanalytics/v3/setup', {
            type: 'other',
            statusCode: 200,
          }),
        ],
      }
    );

    const { checks } = await runPipeline(payload);
    const mismatch = checks.find((c) => c.id === 'env-key-mismatch');
    expect(mismatch).toBeDefined();
    expect(mismatch?.severity).toBe('fail');
  });
});

describe('Health score tiers from check results', () => {
  it('returns critical tier when any check fails', async () => {
    const payload = makeScanPayload({
      pageUrl: 'http://insecure.test',
      page: makeCheckoutPage({
        pageUrl: 'http://insecure.test',
        pageProtocol: 'http:',
        adyenMetadata: makeAdyenMetadata(),
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ environment: 'live', clientKey: 'live_KEY' }),
        },
      }),
    });

    const { health } = await runPipeline(payload);
    expect(health.tier).toBe('critical');
  });

  it('tier is consistent with failing/warning counts', async () => {
    const payload = makeAdyenPayload();
    const { health } = await runPipeline(payload);

    if (health.failing > 0) {
      expect(health.tier).toBe('critical');
    } else if (health.warnings > 0) {
      expect(health.tier).toBe('issues');
    } else {
      expect(health.tier).toBe(health.unverified > 0 ? 'incomplete' : 'excellent');
    }
  });
});

describe('Version detection cascade', () => {
  it('reports detected version as info when available', async () => {
    const payload = makeAdyenPayload(
      { version: '6.1.0' },
      {},
      { versionInfo: makeVersionInfo({ detected: '6.1.0', latest: '6.5.0' }) }
    );

    const { checks } = await runPipeline(payload);
    const versionDetected = checks.find((c) => c.id === 'version-detected');
    expect(versionDetected?.severity).toBe('info');
    expect(versionDetected?.title).toContain('6.1.0');
  });

  it('runs no checks for a page whose SDK metadata reports v5', async () => {
    const { checks, health } = await runPipeline(makeAdyenPayload({ version: '5.72.0' }));
    expect(checks).toEqual([]);
    expect(health.total).toBe(0);
  });

  it('reports missing version when none detected', async () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { bundleType: 'esm', variants: ['dropin'] } }),
      versionInfo: makeVersionInfo({ detected: null }),
    });

    const { checks } = await runPipeline(payload);
    const versionDetected = checks.find((c) => c.id === 'version-detected');
    expect(versionDetected?.severity).not.toBe('pass');
  });
});
