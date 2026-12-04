import { describe, expect, it } from 'vitest';
import {
  buildFindingProjection,
  buildRawConfigSections,
  buildReportExportData,
  compareScans,
  describeScan,
  documentationLinkLabel,
  groupIssues,
  implementationRows,
  sdkNotDetectedGuidance,
  summarizeCoverage,
  summarizeImplementation,
} from '../../../src/shared/export-report';
import { h, render } from 'preact';
import { Report } from '../../../src/report/Report';
import type { CheckResult, ScanResult } from '../../../src/shared/types';
import {
  makeCapturedCheckoutConfig,
  makeCheckoutPage,
  makeScanPayload,
  makeScanResult,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

function makeCheck(overrides: Partial<CheckResult>): CheckResult {
  return {
    id: 'auth-country-code',
    category: 'auth',
    severity: 'fail',
    title: 'Country code missing',
    ...overrides,
  };
}

it('names Adyen in the documentation link text only for Adyen documentation', () => {
  expect(documentationLinkLabel('https://docs.adyen.com/online-payments/web-best-practices/')).toBe(
    'Read Adyen documentation'
  );
  expect(documentationLinkLabel('https://owasp.org/www-project-secure-headers/')).toBe(
    'Read documentation'
  );
});

function makeResult(checks: CheckResult[] = []): ScanResult {
  return makeScanResult({
    pageUrl: 'https://merchant.example/checkout',
    checks,
    health: {
      score: 50,
      passing: 1,
      failing: 1,
      warnings: 0,
      total: 2,
      unverified: 0,
      tier: 'critical',
    },
    payload: makeScanPayload({
      capturedRequests: [
        {
          url: 'https://merchant.example/checkout',
          type: 'main_frame',
          statusCode: 200,
          responseHeaders: [],
        },
        {
          url: 'https://merchant.example/metrics',
          type: 'other',
          statusCode: 200,
          responseHeaders: [],
        },
        {
          url: 'https://checkoutshopper-test.adyen.com/collect',
          type: 'other',
          statusCode: 200,
          responseHeaders: [],
        },
        { url: 'not a URL', type: 'other', statusCode: 0, responseHeaders: [] },
      ],
    }),
  });
}

describe('buildFindingProjection', () => {
  it('groups Best Practices and Security findings by status and counts what was not verified', () => {
    const result = makeResult([
      makeCheck({
        id: 'callback-multiple-submissions',
        category: 'callbacks',
        severity: 'notice',
        title: 'Manual review',
      }),
      makeCheck({
        id: 'security-sri-css',
        category: 'security',
        severity: 'warn',
        title: 'SRI warning',
        impact: 'high',
      }),
      makeCheck({ id: 'auth-locale', severity: 'warn', title: 'Locale warning' }),
      makeCheck({ id: 'auth-country-code', severity: 'fail', title: 'Country failure' }),
      makeCheck({
        id: 'security-https',
        category: 'security',
        severity: 'pass',
        title: 'Zulu pass',
      }),
      makeCheck({
        id: 'security-csp-present',
        category: 'security',
        severity: 'pass',
        title: 'Alpha pass',
      }),
      makeCheck({ id: 'sdk-flavor', category: 'sdk-identity', severity: 'info', title: 'Flavor' }),
      makeCheck({
        id: 'security-hsts',
        category: 'security',
        severity: 'skip',
        title: 'HSTS check skipped.',
        unverified: true,
      }),
    ]);

    const projection = buildFindingProjection(result);

    expect(
      projection.bestPractices.issueGroups.map((group) => [
        group.status,
        group.issues.map((issue) => issue.title),
      ])
    ).toEqual([
      ['fail', ['Country failure']],
      ['warn', ['Locale warning']],
      ['verify', ['Manual review']],
    ]);
    expect(
      projection.security.issueGroups.map((group) => [
        group.status,
        group.issues.map((issue) => issue.title),
      ])
    ).toEqual([['warn', ['SRI warning']]]);
    expect([projection.bestPractices.unverified, projection.security.unverified]).toEqual([0, 1]);
    expect(projection.observations).toEqual([
      { id: 'sdk-flavor', category: 'sdk-identity', title: 'Flavor', detail: null },
    ]);
    expect(projection.security.successfulChecks.map((check) => check.title)).toEqual([
      'Alpha pass',
      'Zulu pass',
    ]);
    expect(projection.bestPractices.successfulChecks).toEqual([]);
    expect(buildReportExportData(result).security.issues.map((issue) => issue.title)).toEqual([
      'SRI warning',
    ]);
  });

  it('keeps one issue order across the projection, JSON rows, and the printed report', () => {
    const result = makeResult([
      makeCheck({ id: 'auth-locale', severity: 'warn', title: 'Locale warning' }),
      makeCheck({
        id: 'risk-df-iframe',
        category: 'risk',
        severity: 'warn',
        impact: 'high',
        title: 'Alpha high warning',
      }),
      makeCheck({ id: 'auth-country-code', severity: 'fail', title: 'Zulu failure' }),
      makeCheck({
        id: 'callback-on-error',
        category: 'callbacks',
        severity: 'notice',
        title: 'Manual review',
      }),
      makeCheck({
        id: 'sdk-bundle-type',
        category: 'sdk-identity',
        severity: 'notice',
        impact: 'low',
        title: 'Low notice',
      }),
    ]);

    const grouped = buildFindingProjection(result).bestPractices.issueGroups;
    const projected = grouped.flatMap((group) => group.issues.map((issue) => issue.title));
    const exported = buildReportExportData(result).bestPractices.issues.map((issue) => issue.title);
    const host = document.createElement('div');
    render(
      h(Report, {
        result,
        metadata: { extensionVersion: '1', browser: 'Test' },
        onExportJson: () => {},
        onExportPdf: () => {},
        onCopyFixPrompt: async () => {},
      }),
      host
    );
    const printed = [
      ...host.querySelectorAll(':scope ul[aria-label="Best practices"] > li strong'),
    ].map((title) => title.textContent.trim());

    expect(grouped.map((group) => group.label)).toEqual([
      'Fail',
      'Warning',
      'Verify manually',
      'Improve',
    ]);
    expect(projected).toEqual([
      'Zulu failure',
      'Alpha high warning',
      'Locale warning',
      'Manual review',
      'Low notice',
    ]);
    expect(exported).toEqual(projected);
    expect(printed).toEqual(projected);
  });

  it('resolves remediation and documentation once for every view', () => {
    const [group] = groupIssues([
      makeCheck({ id: 'auth-country-code', severity: 'fail', title: 'Missing country' }),
    ]);

    expect(group?.issues[0]).toMatchObject({
      impact: 'High impact',
      impactLevel: 'high',
      detail: null,
      remediation:
        'Follow the linked Adyen guidance, apply the configuration change, then rerun the scan.',
      docsUrl: 'https://docs.adyen.com/online-payments/web-best-practices/',
    });
  });

  it('groups any set of issues by status and ignores non-issues', () => {
    const groups = groupIssues([
      makeCheck({ id: 'auth-locale', severity: 'warn', title: 'Zulu warning' }),
      makeCheck({ id: 'security-sri-css', severity: 'warn', title: 'Alpha', impact: 'high' }),
      makeCheck({ id: 'security-hsts', severity: 'notice', title: 'Header', impact: 'low' }),
      makeCheck({ id: 'auth-country-code', severity: 'pass', title: 'Passed' }),
      makeCheck({ id: 'sdk-flavor', severity: 'info', title: 'Flavor' }),
    ]);

    expect(groups.map((group) => [group.status, group.issues.map((c) => c.title)])).toEqual([
      ['warn', ['Alpha', 'Zulu warning']],
      ['improve', ['Header']],
    ]);
  });

  it('shares network filtering, raw config and skipped reasons with exported reports', () => {
    const result = makeResult([
      makeCheck({
        id: '3p-no-sri',
        category: 'third-party',
        severity: 'skip',
        title: 'Third-party SRI check skipped.',
        detail: 'No third-party scripts found.',
      }),
      makeCheck({
        id: 'risk-df-iframe',
        category: 'risk',
        severity: 'skip',
        title: 'Stored result without a skip detail',
      }),
      makeCheck({
        id: 'security-csp-present',
        category: 'security',
        severity: 'skip',
        title: 'CSP presence check skipped.',
        detail: 'Document response headers were not captured.',
        unverified: true,
      }),
    ]);

    const projection = buildFindingProjection(result);
    const exported = buildReportExportData(result);

    expect(
      projection.skippedChecks.map((check) => [check.title, check.reason, check.unverified])
    ).toEqual([
      ['CSP presence check skipped.', 'Document response headers were not captured.', true],
      ['Third-party SRI check skipped.', 'No third-party scripts found.', false],
      ['Stored result without a skip detail', null, false],
    ]);
    expect(projection.network.documentHeaders).toEqual(result.payload.documentHeaders);
    expect(projection.skippedChecks).toEqual(exported.skippedChecks);
    expect(projection.network.capturedRequests.map((request) => request.url)).toEqual([
      'https://merchant.example/checkout',
      'https://checkoutshopper-test.adyen.com/collect',
    ]);
    expect(projection.network).toEqual(exported.network);
    expect(projection.rawConfig).toEqual(exported.rawConfig);
  });
});

function capturedNote(result: ScanResult): string | undefined {
  const { rawConfig } = buildFindingProjection(result);
  return buildRawConfigSections(rawConfig)[0]?.note;
}

function captured(isComplete: boolean): ScanResult {
  const page = makeCheckoutPage({
    observedConfig: { captured: makeCapturedCheckoutConfig({}, isComplete) },
  });
  return makeScanResult({
    payload: makeScanPayload({ page, documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }),
  });
}

describe('scan coverage and identity', () => {
  it('accounts for every check the scan ran', () => {
    const coverage = summarizeCoverage({
      checks: [
        makeCheck({ id: 'auth-country-code', severity: 'fail' }),
        makeCheck({ id: 'auth-locale', severity: 'notice' }),
        makeCheck({ id: 'auth-client-key', severity: 'pass' }),
        makeCheck({ id: 'sdk-flavor', severity: 'info' }),
        makeCheck({ id: 'security-https', severity: 'skip' }),
        makeCheck({ id: 'security-hsts', severity: 'skip', unverified: true }),
        makeCheck({ id: 'security-csp-present', severity: 'skip', unverified: true }),
      ],
    });

    expect(coverage).toEqual({
      run: 7,
      passed: 1,
      findings: 2,
      unverified: 2,
      notApplicable: 1,
      observations: 1,
    });
    expect(buildReportExportData(makeResult()).coverage.run).toBe(0);
  });

  it.each([
    ['captured whole', { captured: makeCapturedCheckoutConfig({}, true) }, 'captured whole'],
    ['captured in part', { captured: makeCapturedCheckoutConfig() }, 'captured in part'],
    ['not captured', {}, 'not captured'],
  ])('stamps a scan with its page and config that was %s', (_label, observedConfig, expected) => {
    const page = makeCheckoutPage({ observedConfig });
    const stamp = describeScan(
      makeScanResult({
        pageUrl: 'https://merchant.example/checkout/pay?token=secret#step',
        payload: makeScanPayload({ page }),
      })
    );

    expect(stamp).toEqual({
      location: 'merchant.example/checkout/pay',
      configCapture: `Checkout config ${expected}`,
    });
  });

  it('keeps a page URL it cannot parse as the scan location', () => {
    expect(describeScan(makeScanResult({ pageUrl: 'not a URL' })).location).toBe('not a URL');
  });

  it('says what a field missing from the captured options means', () => {
    expect(capturedNote(captured(true))).toContain('captured whole');
    expect(capturedNote(captured(false))).toContain('Captured in part');
    expect(capturedNote(makeResult())).toBeUndefined();
  });

  it('capitalises an unknown region like every other unknown attribute', () => {
    const summary = summarizeImplementation(makeResult());

    expect(
      implementationRows({ ...summary, environment: 'live', region: 'unknown' }).find(
        ({ key }) => key === 'region'
      )?.value
    ).toBe('Unknown');
    expect(
      implementationRows({ ...summary, environment: 'live', region: 'EU' }).find(
        ({ key }) => key === 'region'
      )?.value
    ).toBe('EU');
  });

  it('offers the SDK presence guidance only when the scan reported it as an issue', () => {
    const missing = makeResult([
      makeCheck({
        id: 'sdk-detected',
        category: 'sdk-identity',
        severity: 'notice',
        title: 'Adyen Web SDK was not detected on this page.',
        remediation: 'Verify that the Adyen Web SDK is loaded.',
      }),
    ]);

    expect(sdkNotDetectedGuidance(missing)?.remediation).toBe(
      'Verify that the Adyen Web SDK is loaded.'
    );
    expect(sdkNotDetectedGuidance(makeResult())).toBeUndefined();
  });
});

function failing(id: CheckResult['id'], title: string): CheckResult {
  return makeCheck({ id, severity: 'fail', title });
}

describe('compareScans', () => {
  it('counts a finding as resolved only when its check now passes', () => {
    const previous = makeResult([
      failing('auth-country-code', 'Country missing'),
      failing('auth-locale', 'Locale missing'),
      failing('auth-client-key', 'Origin key in use'),
      failing('callback-on-error', 'onError missing'),
    ]);
    const current = {
      ...makeResult([
        makeCheck({ id: 'auth-country-code', severity: 'pass', title: 'Country set' }),
        makeCheck({ id: 'auth-locale', severity: 'skip', title: 'Skipped', unverified: true }),
        failing('callback-on-error', 'onError missing'),
        failing('callback-on-submit', 'onSubmit missing'),
      ]),
      pageUrl: 'https://merchant.example/checkout?attempt=2',
      scannedAt: '2026-09-28T00:05:00.000Z',
    };

    const comparison = compareScans(previous, current);

    expect(comparison).toMatchObject({
      previousScannedAt: previous.scannedAt,
      resolved: [{ id: 'auth-country-code', title: 'Country missing' }],
      unconfirmed: [
        { id: 'auth-locale', title: 'Locale missing' },
        { id: 'auth-client-key', title: 'Origin key in use' },
      ],
      added: [{ id: 'callback-on-submit', title: 'onSubmit missing' }],
      stillOpen: 1,
    });
  });

  it.each([
    ['another path', 'https://merchant.example/cart'],
    ['another origin', 'https://other.example/checkout'],
    ['an unreadable URL', 'not a URL'],
  ])('does not compare with a scan of %s', (_label, pageUrl) => {
    expect(compareScans({ ...makeResult(), pageUrl }, makeResult())).toBeNull();
    expect(compareScans(makeResult(), { ...makeResult(), pageUrl })).toBeNull();
  });
});

describe('wallets projection', () => {
  const warning = makeCheck({
    id: 'wallet-apple-pay-domain',
    category: 'wallets',
    severity: 'warn',
    title: 'Apple Pay domain association file check failed on pay.example.com.',
  });

  it('sets the wallet checks apart and summarizes each wallet in each frame it runs in', () => {
    const page = makeCheckoutPage({
      walletFrames: [
        {
          methods: ['applepay', 'googlepay'],
          hostname: 'pay.example.com',
          embedded: true,
          secureContext: true,
          paymentAllowed: false,
          googlePayScript: 'blocked',
          shown: ['googlepay'],
          cspBlocks: [
            { method: 'googlepay', directive: 'frame-src' },
            { method: 'googlepay', directive: 'connect-src' },
          ],
        },
        { methods: ['applepay'], hostname: '', embedded: false, secureContext: false },
      ],
    });
    const payload = makeScanPayload({
      page,
      analytics: {
        sdk: {},
        rendered: [],
        paymentMethods: [],
        errors: [
          { component: 'paywithgoogle', type: 'sdkDownloadAborted' },
          { component: 'applepay', type: 'ApiError', code: '422' },
        ],
      },
      applePayDomain: {
        hostname: 'pay.example.com',
        basis: 'the checkout iframe that runs Apple Pay',
        certificate: 'adyen',
        status: 'fail',
        message: 'The file URL redirected.',
      },
    });
    const pass = makeCheck({ id: 'wallet-csp-blocked', category: 'wallets', severity: 'pass' });
    const other = makeCheck({ id: 'security-https', category: 'security', severity: 'pass' });
    const { wallets, bestPractices, security } = buildFindingProjection(
      makeScanResult({ payload, checks: [warning, pass, other] })
    );

    expect(wallets.issueGroups.flatMap(({ issues }) => issues.map(({ id }) => id))).toEqual([
      'wallet-apple-pay-domain',
    ]);
    expect(wallets.issueGroups[0]?.issues[0]?.owner).toContain('Adyen Customer Area admin');
    expect(wallets.successfulChecks).toEqual([pass]);
    expect(bestPractices.successfulChecks).toEqual([pass]);
    expect(security.successfulChecks).toEqual([other]);
    expect(wallets.summaries).toEqual([
      {
        title: 'Apple Pay in the checkout iframe on pay.example.com',
        facts: [
          { label: 'Secure context', value: 'Yes' },
          { label: 'Payment permission', value: 'Denied' },
          { label: 'Wallet script', value: 'No load observed' },
          { label: 'Shown in the page', value: 'No' },
          { label: 'Blocked by CSP', value: 'No block observed' },
          { label: 'Errors Adyen Web reported', value: 'ApiError 422' },
          { label: 'Domain association file', value: 'pay.example.com: The file URL redirected.' },
        ],
      },
      {
        title: 'Google Pay in the checkout iframe on pay.example.com',
        facts: [
          { label: 'Secure context', value: 'Yes' },
          { label: 'Payment permission', value: 'Denied' },
          { label: 'Wallet script', value: 'Blocked by CSP' },
          { label: 'Shown in the page', value: 'Yes' },
          { label: 'Blocked by CSP', value: 'frame-src, connect-src' },
          { label: 'Errors Adyen Web reported', value: 'sdkDownloadAborted' },
        ],
      },
      expect.objectContaining({ title: 'Apple Pay in the top-level page' }) as unknown,
    ]);
  });

  it('says what a scan did not report or check', () => {
    const page = makeCheckoutPage({
      walletFrames: [{ methods: ['applepay'], hostname: 'shop.example.com', embedded: false }],
    });
    const { summaries } = buildFindingProjection(
      makeScanResult({ payload: makeScanPayload({ page }) })
    ).wallets;
    expect(summaries[0]?.facts).toEqual(
      expect.arrayContaining([
        { label: 'Secure context', value: 'Not reported' },
        { label: 'Payment permission', value: 'Not reported' },
        { label: 'Errors Adyen Web reported', value: 'None observed' },
        { label: 'Domain association file', value: 'Not checked' },
      ])
    );
    expect(buildFindingProjection(makeScanResult()).wallets.summaries).toEqual([]);
  });
});
