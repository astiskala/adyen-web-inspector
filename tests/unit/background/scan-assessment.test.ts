import { describe, expect, it, vi } from 'vitest';
import { assessScan as assessScanWithFiles } from '../../../src/background/scan-assessment';
import { ALL_CHECKS } from '../../../src/checks/index';
import {
  makeAdyenMetadata,
  makeAnalytics,
  makeCapturedCheckoutConfig,
  makeCheckoutPage,
  makeDocumentHeaders,
  makeHeader,
  makeRequest,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

type Evidence = Parameters<typeof assessScanWithFiles>[0];
type FetchScriptText = Parameters<typeof assessScanWithFiles>[1];

const probeFile = vi.fn<Parameters<typeof assessScanWithFiles>[2]>(async () => ({
  status: 'unavailable',
}));

/**
Assesses evidence of a page whose files cannot be read.
*/
function assessScan(
  evidence: Evidence,
  fetchScriptText: FetchScriptText
): ReturnType<typeof assessScanWithFiles> {
  return assessScanWithFiles(evidence, fetchScriptText, probeFile);
}

function makeEvidence(overrides: Partial<Evidence> = {}): Evidence {
  return {
    tabId: 7,
    page: makeCheckoutPage(),
    traffic: {
      documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
      capturedRequests: [],
      analytics: null,
    },
    latestVersion: '6.32.0',
    scannedAt: '2026-09-28T00:00:00.000Z',
    ...overrides,
  };
}

describe('assessScan', () => {
  it.each([
    {
      name: 'metadata',
      page: makeCheckoutPage({ adyenMetadata: makeAdyenMetadata({ version: '5.72.0' }) }),
    },
    {
      name: 'analytics',
      page: makeCheckoutPage(),
      analytics: makeAnalytics({ version: '5.72.0' }),
    },
    {
      name: 'self-hosted script URL',
      page: makeCheckoutPage({ scripts: [{ src: 'https://example.com/sdk/5.72.0/adyen.js' }] }),
    },
    {
      name: 'request URL',
      page: makeCheckoutPage(),
      capturedRequests: [
        makeRequest('https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/5.72.0/adyen.css'),
      ],
    },
  ])('refuses checks for a trusted v5 $name', async ({ page, ...signals }) => {
    const runs = ALL_CHECKS.map((check) => vi.spyOn(check, 'run'));
    try {
      const result = await assessScan(
        makeEvidence({
          page,
          traffic: { ...makeEvidence().traffic, ...signals },
        }),
        vi.fn()
      );
      expect(result.sdkSupport).toEqual({ status: 'unsupported', version: '5.72.0' });
      expect(result.checks).toEqual([]);
      expect(result.health.total).toBe(0);
      expect(result.attributes).toBeDefined();
      expect(result.sdkPresence).toBeDefined();
      expect(result.standardCompliance.status).not.toBe('met');
      for (const run of runs) expect(run).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('refuses unversioned legacy API evidence but trusts a v6 version over it', async () => {
    const page = makeCheckoutPage({ legacyCheckoutApi: true });
    const legacy = await assessScan(makeEvidence({ page }), vi.fn());
    expect(legacy.sdkSupport).toEqual({ status: 'unsupported', version: null });
    expect(legacy.checks).toEqual([]);
    const supported = await assessScan(
      makeEvidence({
        page: { ...page, adyenMetadata: makeAdyenMetadata({ version: '6.0.0' }) },
      }),
      vi.fn()
    );
    expect(supported.sdkSupport).toEqual({ status: 'supported', version: '6.0.0' });
    expect(supported.checks).toHaveLength(ALL_CHECKS.length);
  });

  it('runs checks for bundle-only v5 hints and unknown versions', async () => {
    const page = makeCheckoutPage({ scripts: [{ src: 'https://example.com/main.js' }] });
    const bundle = await assessScan(
      makeEvidence({ page }),
      vi.fn().mockResolvedValue('adyen-web 5.72.0')
    );
    expect(bundle.sdkSupport).toEqual({ status: 'unknown' });
    expect(bundle.checks).toHaveLength(ALL_CHECKS.length);
    const unknown = await assessScan(makeEvidence(), vi.fn());
    expect(unknown.sdkSupport).toEqual({ status: 'unknown' });
    expect(unknown.checks).toHaveLength(ALL_CHECKS.length);
  });

  it('resolves the SDK version with its source and npm release date', async () => {
    const fetchScriptText = vi.fn();
    const page = makeCheckoutPage({ adyenMetadata: makeAdyenMetadata({ version: '6.30.0' }) });
    const releaseDates = { '6.30.0': '2026-01-10T00:00:00.000Z' };

    const result = await assessScan(makeEvidence({ page, releaseDates }), fetchScriptText);

    expect(result.payload.versionInfo).toEqual({
      detected: '6.30.0',
      source: 'metadata',
      latest: '6.32.0',
      detectedReleasedAt: '2026-01-10T00:00:00.000Z',
    });
    expect(fetchScriptText).not.toHaveBeenCalled();
  });

  it('reads captured request URLs before fetching bundles', async () => {
    const fetchScriptText = vi.fn().mockResolvedValue('adyen-web 6.19.0');
    const page = makeCheckoutPage({ scripts: [{ src: 'https://example.com/main.js' }] });
    const cdn = makeRequest(
      'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.21.0/adyen.css'
    );

    const result = await assessScan(
      makeEvidence({
        page,
        traffic: { ...makeEvidence().traffic, capturedRequests: [cdn] },
      }),
      fetchScriptText
    );

    expect(result.payload.versionInfo).toMatchObject({ detected: '6.21.0', source: 'request-url' });
    expect(fetchScriptText).not.toHaveBeenCalled();
  });

  it('fetches same-origin bundles only when stronger version signals are absent', async () => {
    const fetchScriptText = vi.fn().mockResolvedValue('/* @adyen/adyen-web 6.20.0 */');
    const page = makeCheckoutPage({ scripts: [{ src: 'https://example.com/main.js' }] });

    const result = await assessScan(makeEvidence({ page }), fetchScriptText);

    expect(fetchScriptText).toHaveBeenCalledWith('https://example.com/main.js');
    expect(result.payload.versionInfo).toMatchObject({ detected: '6.20.0', source: 'bundle' });
    const noVersion = await assessScan(makeEvidence(), vi.fn().mockResolvedValue(null));
    expect(noVersion.payload.versionInfo).toEqual({ detected: null, latest: '6.32.0' });
  });

  it('evaluates the assembled payload', async () => {
    const url = 'https://example.com/checkout';
    const script = 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.30.0/adyen.js';
    const locale = makeRequest('https://checkoutshopper-test.adyen.com/translations/fr-FR.json');
    const documentHeaders = makeDocumentHeaders([
      makeHeader('content-security-policy', "default-src 'self'"),
    ]);
    const evidence = makeEvidence({
      page: makeCheckoutPage({
        adyenMetadata: makeAdyenMetadata({ version: '6.30.0' }),
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ locale: undefined, hasSession: true }),
        },
        hasDropinDOM: true,
        scripts: [{ src: script }],
      }),
      traffic: {
        documentHeaders,
        capturedRequests: [makeRequest(script), locale],
        analytics: null,
      },
    });

    const result = await assessScan(evidence, vi.fn());

    expect(result).toMatchObject({ tabId: 7, pageUrl: url, scannedAt: evidence.scannedAt });
    expect(result.payload.capturedRequests).toBe(evidence.traffic.capturedRequests);
    expect(result.payload.documentHeaders).toBe(documentHeaders);
    expect(result.payload.page.observedConfig.inferred['adyen-request']?.locale).toBe('fr-FR');
    expect(result.checks).toHaveLength(ALL_CHECKS.length);
    expect(result.checks.find((check) => check.id === 'security-csp-present')?.severity).toBe(
      'pass'
    );
    expect(result.checks.find((check) => check.id === 'sdk-detected')?.severity).toBe('info');
    expect(result.sdkPresence).toEqual({ detected: true, source: 'metadata' });
    expect(result.health.total).toBeGreaterThan(0);
    expect(result.standardCompliance).toEqual({ status: 'met', reasons: [] });
  });

  it('runs every check with the conclusions it stores on the result', async () => {
    const runs = ALL_CHECKS.map((check) => vi.spyOn(check, 'run'));

    const result = await assessScan(makeEvidence(), vi.fn());

    for (const run of runs) {
      const [, conclusions] = run.mock.calls[0] ?? [];
      expect(conclusions?.attributes).toBe(result.attributes);
      expect(conclusions?.sdkPresence).toBe(result.sdkPresence);
    }
    vi.restoreAllMocks();
  });

  it('requests the Apple Pay association file only for a supported checkout that needs it', async () => {
    const live = makeCapturedCheckoutConfig({ clientKey: 'live_XXXX', environment: 'live' });
    const applePay = {
      observedConfig: { captured: live },
      walletFrames: [{ methods: ['applepay'], hostname: 'shop.merchant.com', embedded: false }],
    } as const;
    probeFile.mockClear();

    const legacy = makeCheckoutPage({
      ...applePay,
      adyenMetadata: makeAdyenMetadata({ version: '5.72.0' }),
    });
    const unsupported = await assessScan(makeEvidence({ page: legacy }), vi.fn());
    expect(unsupported.payload.applePayDomain).toBeUndefined();
    expect(probeFile).not.toHaveBeenCalled();

    const supported = await assessScan(makeEvidence({ page: makeCheckoutPage(applePay) }), vi.fn());
    expect(supported.payload.applePayDomain).toMatchObject({
      hostname: 'shop.merchant.com',
      status: 'inconclusive',
    });
    expect(probeFile).toHaveBeenCalledExactlyOnceWith(
      'https://shop.merchant.com/.well-known/apple-developer-merchantid-domain-association'
    );
  });
});
