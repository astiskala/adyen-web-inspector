import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Report } from '../../../src/report/Report';
import type { ReportMetadata } from '../../../src/shared/export-metadata';
import type { CheckResult, ScanResult } from '../../../src/shared/types';
import {
  makeCheckoutPage,
  makeScanPayload,
  makeScanResult,
  makeCapturedConfig,
  makeAdyenPayload,
  makeHeader,
  makeVersionInfo,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

function makeResult(overrides: Partial<ScanResult> = {}): ScanResult {
  return makeScanResult({
    scannedAt: '2026-03-18T00:00:00.000Z',
    payload: makeAdyenPayload(),
    health: {
      score: 100,
      passing: 1,
      failing: 0,
      warnings: 0,
      total: 1,
      unverified: 0,
      tier: 'excellent',
    },
    standardCompliance: { status: 'met', reasons: [] },
    ...overrides,
  });
}

afterEach(() => {
  document.body.replaceChildren();
});

const METADATA: ReportMetadata = {
  extensionVersion: '1.2.3',
  browser: 'Google Chrome 135.0.0.0 on macOS',
};

function renderReport(
  result: ScanResult,
  properties: {
    initialRaw?: boolean;
    onExportJson?: (isRaw: boolean) => void;
    onCopyFixPrompt?: (result: ScanResult) => Promise<void>;
  } = {}
): HTMLElement {
  const host = document.createElement('div');
  // Connected, because browsers fire a checkbox's change event only in a document.
  document.body.append(host);
  render(
    h(Report, {
      result,
      metadata: METADATA,
      onExportJson: () => {},
      onExportPdf: () => {},
      onCopyFixPrompt: async () => {},
      ...properties,
    }),
    host
  );
  return host;
}

function findButton(host: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((button) =>
    button.textContent.trim().startsWith(label)
  );
}

function makeCheck(overrides: Partial<CheckResult>): CheckResult {
  return {
    id: 'auth-client-key',
    category: 'auth',
    severity: 'warn',
    title: 'Client key could not be confirmed.',
    remediation: 'Verify the configured client key.',
    ...overrides,
  };
}

describe('Report', () => {
  it('renders an upgrade message without export controls for an unsupported handoff', () => {
    const host = renderReport(makeResult({ sdkSupport: { status: 'unsupported', version: null } }));
    expect(host.textContent).toContain('Adyen Web version outdated');
    expect(host.textContent).toContain('an Adyen Web version earlier than v6');
    expect(host.textContent).toContain('Adyen Web Inspector inspects version 6 or later.');
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(host.textContent).not.toContain('Integration health report');
  });

  it('filters findings without deleting the rows needed for the PDF', async () => {
    const host = renderReport(
      makeResult({
        checks: [
          makeCheck({ severity: 'warn', title: 'Warning from the scan' }),
          makeCheck({
            id: 'security-hsts',
            category: 'security',
            severity: 'notice',
            title: 'Notice from the scan',
          }),
        ],
      })
    );
    const filter = findButton(host, 'Verify manually');

    await act(() => {
      filter?.click();
    });

    expect(filter?.getAttribute('aria-pressed')).toBe('true');
    expect(host.textContent).toContain('No findings match this filter.');
    expect(host.querySelector('[data-status="warn"]')?.textContent).toContain(
      'Warning from the scan'
    );
    expect(host.querySelector('[data-status="verify"]')?.textContent).toContain(
      'Notice from the scan'
    );
    expect(host.querySelector('#finding-security-hsts')).not.toBeNull();
  });

  it('escapes page-controlled values, including a forged request status', () => {
    const hostile = '"><img src=x onerror=alert(1)>';
    const page = makeCheckoutPage({
      observedConfig: { captured: makeCapturedConfig({ locale: hostile }) },
    });
    const result = makeResult({
      pageUrl: `https://example.com/${hostile}`,
      checks: [makeCheck({ title: hostile, detail: hostile, remediation: hostile })],
      payload: makeScanPayload({
        capturedRequests: [
          {
            url: `https://checkoutshopper-test.adyen.com/${hostile}`,
            type: 'script',
            responseHeaders: [],
            // A tampered page extraction can carry any JSON value here.
            statusCode: hostile as unknown as number,
          },
        ],
        page,
      }),
    });

    const host = renderReport(result);
    expect(host.querySelector(':scope main img')).toBeNull();
    expect(host.textContent).toContain(hostile);
  });

  it('renders issues and successful checks in separate sections', () => {
    const result = makeResult({
      pageUrl: 'https://example.com/checkout?cart=123',
      checks: [
        makeCheck({
          id: 'auth-client-key',
          category: 'auth',
          severity: 'warn',
          title: 'Client key format could not be verified.',
        }),
        makeCheck({
          id: 'callback-on-submit',
          category: 'callbacks',
          severity: 'pass',
          title: 'onSubmit callback detected.',
        }),
        makeCheck({
          id: 'security-https',
          category: 'security',
          severity: 'fail',
          title: 'Checkout page is not served over HTTPS.',
          remediation: 'Serve the checkout page over HTTPS.',
        }),
        makeCheck({
          id: 'security-sri-script',
          category: 'security',
          severity: 'pass',
          title: 'Adyen script tags use SRI.',
        }),
        makeCheck({
          id: '3p-no-sri',
          category: 'third-party',
          severity: 'skip',
          title: 'Third-party SRI review',
          detail: 'No third-party scripts detected.',
        }),
      ],
    });

    const host = renderReport(result);

    const headings = [...host.querySelectorAll('h2')].map((heading) => heading.textContent.trim());
    expect(headings).toEqual([
      'Fix first',
      'About this report',
      'Implementation attributes',
      'Findings',
      'Could not verify 0',
      'Successful checks',
      'Observations 0',
      'Not applicable 1',
      'Network 0',
      'Extracted config',
    ]);
    expect(host.textContent).toContain('https://example.com/checkout?cart=…');
    expect(host.textContent).not.toContain('cart=123');

    expect(host.textContent).toContain('onSubmit callback detected.');
    expect(host.textContent).toContain('Adyen script tags use SRI.');
    expect(host.textContent).toContain('Client key format could not be verified.');
    expect(host.textContent).toContain('Checkout page is not served over HTTPS.');
  });

  it('renders unmet criteria, captured traffic, extracted config and empty sections', () => {
    const capturedConfig = makeCapturedConfig({ clientKey: 'live_CLIENTKEY', environment: 'live' });
    const result = makeResult({
      health: {
        score: 0,
        passing: 0,
        failing: 1,
        warnings: 0,
        total: 1,
        unverified: 0,
        tier: 'critical',
      },
      standardCompliance: {
        status: 'not-met',
        reasons: ['Web Drop-in 6.30.0 or later is required.'],
      },
      checks: [
        makeCheck({
          id: 'security-https',
          category: 'security',
          severity: 'fail',
          title: 'Checkout page is not served over HTTPS.',
          observed: 'Page protocol "http:"',
          detail: 'Payment pages on live environments must use HTTPS.',
        }),
      ],
      payload: makeScanPayload({
        documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
        capturedRequests: [
          {
            url: 'https://checkoutshopper-live.adyen.com/checkoutshopper/v1/sessions',
            type: 'other',
            responseHeaders: [],
            statusCode: 0,
          },
        ],
        page: makeCheckoutPage({
          observedConfig: {
            captured: capturedConfig,
            component: { countryCode: 'NL' },
          },
        }),
      }),
    });

    const host = renderReport(result);
    const text = host.textContent;

    expect(text).toContain('Standard Drop-in criteria not met');
    expect(text).toContain('Web Drop-in 6.30.0 or later is required.');
    expect(text).toContain('Observed: Page protocol "http:"');
    expect(text).toContain('Owner: Web platform or infrastructure team');
    expect(text).toContain('Region');
    expect(text).toContain('No best-practice findings in the checks that ran.');
    expect(text).toContain('No successful checks recorded.');
    expect(text).toContain('Every applicable check could be verified.');
    expect(text).toContain('No checks were skipped as not applicable.');
    expect(text).toContain('No observations recorded.');
    expect(text).toContain("could not read the checkout document's response headers");
    expect(text).toContain('Captured in part: a field missing here may still be set.');
    expect(text).toContain('checkoutshopper-live.adyen.com/checkoutshopper/v1/sessions');
    expect(text).toContain('live_…');
    expect(text).not.toContain('live_CLIENTKEY');
    expect(text).toContain('No inferred config captured.');
    expect([...host.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      'https://docs.adyen.com/standard',
      'https://github.com/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md#security-https',
      'https://docs.adyen.com/online-payments/web-best-practices/',
    ]);
  });

  it('includes inspected URL, extension version, and browser details', () => {
    const host = renderReport(makeResult());
    const bodyText = host.textContent;
    const [metadataList] = host.querySelectorAll('dl');

    expect(bodyText).toContain('Inspected URL');
    expect(bodyText).toContain('https://example.com/checkout');
    expect(bodyText).toContain('Extension version');
    expect(bodyText).toContain('1.2.3');
    expect(bodyText).toContain('Browser');
    expect(bodyText).toContain('Google Chrome 135.0.0.0 on macOS');
    expect(bodyText).toContain('Generated by Adyen Web Inspector v1.2.3');
    expect(bodyText).toContain('Checkout config captured whole');
    expect(bodyText).toContain(
      'Adyen Web Inspector is an independent tool and not an official Adyen product.'
    );
    expect(metadataList?.textContent).toContain('Inspected URL');
  });
});

describe('Report attributes', () => {
  it('labels the score by tier and leaves out what a test integration does not have', () => {
    const versionInfo = makeVersionInfo({ detected: null });
    const host = renderReport(
      makeResult({
        health: {
          score: 50,
          passing: 1,
          failing: 0,
          warnings: 1,
          total: 2,
          unverified: 0,
          tier: 'issues',
        },
        payload: makeAdyenPayload({}, { environment: 'test' }, { versionInfo }),
      })
    );
    const labelled = new Map(
      [...host.querySelectorAll(':scope dl dt')].map((label) => [
        label.textContent,
        label.nextElementSibling?.textContent,
      ])
    );

    expect(host.querySelector('[role="meter"]')?.getAttribute('aria-valuetext')).toBe(
      '50 of 100, Needs attention'
    );
    expect(labelled.get('SDK Version')).toBe('Unknown');
    expect(labelled.has('Region')).toBe(false);
  });
});

describe('Report skipped checks', () => {
  it('shows a dash for a skipped check without a recorded reason', () => {
    const cells = renderReport(
      makeResult({
        checks: [
          { id: '3p-no-sri', category: 'third-party', severity: 'skip', title: 'SRI skipped' },
        ],
      })
    ).querySelectorAll(':scope table[aria-label="Checks that do not apply"] td');

    expect(cells[0]?.textContent).toContain('SRI skipped');
    expect(cells[0]?.querySelector('a')?.textContent).toBe('3p-no-sri');
    expect(cells[1]?.textContent).toBe('—');
  });

  it('lists what the scan could not verify apart from what does not apply', () => {
    const host = renderReport(
      makeResult({
        checks: [
          {
            id: 'security-csp-present',
            category: 'security',
            severity: 'skip',
            title: 'CSP presence check skipped.',
            detail: 'Document response headers were not captured.',
            unverified: true,
          },
          {
            id: 'security-https',
            category: 'security',
            severity: 'skip',
            title: 'HTTPS check skipped.',
            detail: 'Not required for test environment.',
          },
          {
            id: 'auth-client-key',
            category: 'auth',
            severity: 'skip',
            title: 'Client key check skipped.',
            unverified: true,
          },
          {
            id: 'auth-locale',
            category: 'auth',
            severity: 'skip',
            title: 'Locale check skipped.',
            unverified: true,
          },
        ],
      })
    );

    expect(
      host.querySelector('table[aria-label="Checks that could not be verified"]')?.textContent
    ).toContain('Document response headers were not captured.');
    expect(
      host.querySelector('table[aria-label="Checks that do not apply"]')?.textContent
    ).toContain('Not required for test environment.');
    expect(host.textContent).toContain(
      '1 security check could not be verified; see Could not verify.'
    );
    expect(host.textContent).toContain(
      '2 best-practice checks could not be verified; see Could not verify.'
    );
    expect(host.textContent).toContain('3 could not be verified, 1 did not apply');
  });
});

const FETCHED_HEADERS: ScanResult['payload']['documentHeaders'] = {
  status: 'observed',
  url: 'https://example.com/checkout',
  source: 'fetched',
  headers: [makeHeader('referrer-policy', 'no-referrer')],
};

describe('Report as a handoff', () => {
  const fails = (
    [
      ['auth-country-code', 'auth'],
      ['callback-on-submit', 'callbacks'],
      ['callback-on-error', 'callbacks'],
    ] as const
  ).map(([id, category], index) =>
    makeCheck({
      id,
      category,
      severity: 'fail',
      title: `Failure ${index + 1}`,
      detail: `Consequence ${index + 1}`,
      remediation: `Remedy ${index + 1}`,
    })
  );

  it('says what was checked, what a scan cannot show, and who produced it', () => {
    const about = renderReport(
      makeResult({
        checks: [
          ...fails,
          makeCheck({ id: 'auth-locale', severity: 'pass', title: 'Locale set' }),
          makeCheck({
            id: 'sdk-flavor',
            category: 'sdk-identity',
            severity: 'info',
            title: 'Flavor',
          }),
        ],
      })
    ).querySelector('[aria-label="About this report"]')?.textContent;

    expect(about).toContain(
      '5 checks ran against what the browser showed for this page at the scan time: 1 passed, 3 are findings, 0 could not be verified, 0 did not apply, and 1 are observations without a verdict.'
    );
    expect(about).toContain('it does not show that a payment succeeds');
    expect(about).toContain('not an official Adyen product');
    expect(about).toContain('are redacted in this report');
  });

  it('gives the first fixes a consequence, a fix, and an owner, and links to the rest', () => {
    const host = renderReport(
      makeResult({
        checks: [
          ...fails,
          makeCheck({ id: 'auth-locale', severity: 'warn', title: 'Fourth' }),
          makeCheck({ id: 'security-hsts', category: 'security', severity: 'notice' }),
        ],
      })
    );
    const fixFirst = [...host.querySelectorAll('section')].find(
      (section) => section.querySelector('h2')?.textContent === 'Fix first'
    );

    expect([...(fixFirst?.querySelectorAll('li') ?? [])].map((item) => item.textContent)).toEqual([
      'Failure 1Consequence 1Fix: Remedy 1Owner: Frontend developers, with an Adyen Customer Area admin for credentials',
      'Failure 2Consequence 2Fix: Remedy 2Owner: Frontend developers',
      'Failure 3Consequence 3Fix: Remedy 3Owner: Frontend developers',
    ]);
    expect(fixFirst?.querySelector('a')?.textContent).toBe('2 more findings below');
    expect(fixFirst?.querySelector('a')?.getAttribute('href')).toBe('#findings');
    expect(host.querySelector('#findings')).not.toBeNull();
  });

  it('counts a single remaining finding and omits a consequence the check did not give', () => {
    const host = renderReport(
      makeResult({
        checks: [
          makeCheck({ severity: 'warn', title: 'Only warning' }),
          makeCheck({ id: 'security-hsts', category: 'security', severity: 'notice' }),
        ],
      })
    );

    expect(host.textContent).toContain('1 more finding below');
    expect(host.textContent).toContain('Only warningFix: Verify the configured client key.');
  });

  it('says there is nothing to fix first, without a link, when nothing fails or warns', () => {
    const host = renderReport(makeResult());

    expect(host.textContent).toContain('No fails or warnings to fix.');
    expect(host.textContent).not.toContain('below');
  });

  it('gives no health grade to a scan that saw no active checkout', () => {
    const host = renderReport(makeScanResult());

    expect(host.textContent).toContain('No active checkout was inspected');
    expect(host.querySelector('[role="meter"]')).toBeNull();
  });

  it('shows observations and the checkout document headers the checks read', () => {
    const host = renderReport(
      makeResult({
        checks: [
          makeCheck({
            id: 'flow-type',
            category: 'callbacks',
            severity: 'info',
            title: 'Integration flow type: Sessions flow.',
            detail: 'Sessions flow inferred from a session object.',
          }),
          makeCheck({
            id: 'sdk-detected',
            category: 'sdk-identity',
            severity: 'info',
            title: 'SDK',
          }),
          makeCheck({
            id: 'risk-df-iframe',
            category: 'risk',
            severity: 'pass',
            title: 'Device fingerprint iframe loaded.',
            detail: 'This does not verify successful fingerprint collection.',
          }),
        ],
        payload: makeAdyenPayload({}, {}, { documentHeaders: FETCHED_HEADERS }),
      })
    );
    const observations = host.querySelector('table[aria-label="Observations"]');
    const headers = host.querySelector('table[aria-label="Checkout document headers"]');

    expect(observations?.textContent).toContain('Sessions flow inferred from a session object.');
    expect(observations?.querySelector(':scope tr:last-child td.muted')?.textContent).toBe('—');
    expect(host.textContent).toContain('This does not verify successful fingerprint collection.');
    expect(headers?.textContent).toContain('referrer-policyno-referrer');
    expect(host.textContent).toContain('From a separate request the scan made for the document');
    const captured = makeResult({ payload: makeAdyenPayload() });
    expect(renderReport(captured).textContent).toContain(
      "From the tab's own response during the scan."
    );
  });
});

describe('Report redaction', () => {
  const sensitive = makeResult({
    pageUrl: 'https://example.com/checkout?email=jane.doe%40example.com',
    payload: makeAdyenPayload({}, { clientKey: 'test_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345' }),
  });

  it('redacts by default and shows the raw evidence when the reader asks for it', async () => {
    const onExportJson = vi.fn();
    const host = renderReport(sensitive, { onExportJson });
    const toggle = host.querySelector<HTMLInputElement>('input[type="checkbox"]');

    expect(host.textContent).not.toContain('jane.doe');
    expect(host.textContent).toContain('test_…2345');
    findButton(host, 'Export JSON')?.click();
    expect(onExportJson).toHaveBeenLastCalledWith(false);

    await act(() => {
      toggle?.click();
    });

    expect(host.textContent).toContain('jane.doe%40example.com');
    expect(host.textContent).toContain('test_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345');
    expect(host.textContent).toContain('This report includes the raw evidence');
    findButton(host, 'Export JSON')?.click();
    expect(onExportJson).toHaveBeenLastCalledWith(true);
  });

  it('opens with the raw evidence when the view that opened it asked for it', () => {
    const host = renderReport(sensitive, { initialRaw: true });

    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
    expect(host.textContent).toContain('jane.doe%40example.com');
  });
});

function preview(host: HTMLElement): HTMLDetailsElement | undefined {
  return [...host.querySelectorAll('details')].find(
    (details) => details.querySelector('summary')?.textContent === 'Fix prompt for a coding agent'
  );
}

async function copyFrom(host: HTMLElement): Promise<void> {
  await act(async () => {
    findButton(host, 'Copy fix prompt')?.click();
    await Promise.resolve();
  });
}

describe('Report fix prompt', () => {
  const failing = makeResult({
    pageUrl: 'https://example.com/checkout?email=jane.doe%40example.com',
    checks: [
      makeCheck({
        id: 'security-https',
        category: 'security',
        severity: 'fail',
        title: 'Live environment must be served over HTTPS.',
        observed: 'https://example.com/checkout?email=jane.doe%40example.com',
      }),
    ],
  });

  it('previews the prompt the toolbar copies, redacted whatever the evidence setting', async () => {
    const onCopyFixPrompt = vi.fn().mockResolvedValue(undefined);
    const host = renderReport(failing, { initialRaw: true, onCopyFixPrompt });
    const prompt = preview(host)?.querySelector('pre')?.textContent;

    expect(prompt).toContain('### 1. Live environment must be served over HTTPS.');
    expect(prompt).toContain('- Observed: https://example.com/checkout?email=…');
    expect(prompt).not.toContain('jane.doe');
    expect(preview(host)?.open).toBe(false);

    await copyFrom(host);

    expect(onCopyFixPrompt).toHaveBeenCalledWith(failing);
    expect(host.querySelector(':scope header [role="status"]')?.textContent).toBe('Copied');
  });

  it('says when the prompt could not be copied', async () => {
    const host = renderReport(failing, {
      onCopyFixPrompt: vi.fn().mockRejectedValue(new Error('clipboard blocked')),
    });

    await copyFrom(host);

    expect(host.querySelector(':scope header [role="status"]')?.textContent).toBe('Could not copy');
  });

  it('offers no prompt for a scan with nothing to fix, and says why', () => {
    const host = renderReport(makeResult());

    expect(findButton(host, 'Copy fix prompt')?.disabled).toBe(true);
    expect(host.querySelector(':scope header [role="status"]')?.textContent).toBe(
      'No findings to fix'
    );
    expect(preview(host)).toBeUndefined();
  });
});
