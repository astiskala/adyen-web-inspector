import { describe, expect, it } from 'vitest';
import {
  copyFixPrompt,
  exportJson,
  openReport,
  takeReport,
} from '../../../src/shared/report-export';
import { createFakeReportBrowser } from '../../fixtures/fakeReportBrowser';
import { makeScanResult } from '../../fixtures/makeScanPayload';

const REPORT_PAGE = 'chrome-extension://inspector/report/report.html';

describe('Report handoff', () => {
  it('hands the result to the report page, which takes it out of shared storage once', async () => {
    const browser = createFakeReportBrowser();
    const result = makeScanResult({ pageUrl: 'https://merchant.example/checkout' });

    await openReport(result, browser);
    const [url = ''] = browser.opened;
    const report = await takeReport(url, browser);

    expect(url.startsWith(`${REPORT_PAGE}?`)).toBe(true);
    expect(report).toMatchObject({
      result: { pageUrl: 'https://merchant.example/checkout' },
      metadata: { extensionVersion: '1.4.0' },
      printOnOpen: false,
      raw: false,
      finding: null,
    });
    expect(browser.storage.size).toBe(0);
  });

  it('shows the report again when its tab reloads, but not in another tab', async () => {
    const browser = createFakeReportBrowser();
    await openReport(makeScanResult({ pageUrl: 'https://merchant.example/checkout' }), browser);
    const [url = ''] = browser.opened;
    await takeReport(url, browser);

    await expect(takeReport(url, browser)).resolves.toMatchObject({
      result: { pageUrl: 'https://merchant.example/checkout' },
    });
    browser.kept.clear();
    await expect(takeReport(url, browser)).resolves.toEqual({
      error: 'The export data was unavailable. Please rerun the scan and try again.',
    });
  });

  it('opens the report printing, with raw evidence, or at a finding when asked', async () => {
    const browser = createFakeReportBrowser();
    await openReport(makeScanResult(), browser, {
      print: true,
      raw: true,
      finding: 'security-csp-present',
    });

    await expect(takeReport(browser.opened[0] ?? '', browser)).resolves.toMatchObject({
      printOnOpen: true,
      raw: true,
      finding: 'security-csp-present',
    });
  });

  it('removes the handoff again when the report tab cannot be opened', async () => {
    const browser = createFakeReportBrowser();
    browser.failing.add('open');

    await expect(openReport(makeScanResult(), browser)).rejects.toThrow('tab creation failed');
    expect(browser.storage.size).toBe(0);
  });

  it('reports the tab failure even when the handoff cannot be removed', async () => {
    const browser = createFakeReportBrowser();
    browser.failing.add('open').add('remove');

    await expect(openReport(makeScanResult(), browser)).rejects.toThrow('tab creation failed');
  });

  it('builds the report when the taken result cannot be removed', async () => {
    const browser = createFakeReportBrowser();
    await openReport(makeScanResult(), browser);
    browser.failing.add('remove');

    await expect(takeReport(browser.opened[0] ?? '', browser)).resolves.toHaveProperty('result');
  });

  it.each([REPORT_PAGE, `${REPORT_PAGE}?token=`])(
    'explains a report page opened without a token: %s',
    async (url) => {
      await expect(takeReport(url, createFakeReportBrowser())).resolves.toEqual({
        error: 'The request was missing its report token. Open the report from a scan result.',
      });
    }
  );

  it.each([
    ['missing', undefined],
    ['not a scan result', { pageUrl: 42 }],
  ])('explains handed-over data that is %s', async (_label, value) => {
    const browser = createFakeReportBrowser();
    await openReport(makeScanResult(), browser);
    browser.storage.set(browser.storage.keys().toArray()[0] ?? '', value);

    await expect(takeReport(browser.opened[0] ?? '', browser)).resolves.toHaveProperty(
      'error',
      'The export data was unavailable. Please rerun the scan and try again.'
    );
  });

  it('explains handed-over data that storage could not read', async () => {
    const browser = createFakeReportBrowser();
    await openReport(makeScanResult(), browser);
    browser.failing.add('read');

    await expect(takeReport(browser.opened[0] ?? '', browser)).resolves.toHaveProperty('error');
  });
});

describe('exportJson', () => {
  const result = makeScanResult({
    pageUrl: 'https://merchant.example/checkout?email=jane.doe%40example.com',
    scannedAt: '2026-03-18T01:20:05.000Z',
  });

  it('downloads the JSON report redacted, named after the scanned host and scan time', () => {
    const browser = createFakeReportBrowser();

    exportJson(result, browser);

    const [download] = browser.downloads;
    expect(download?.filename).toBe('adyen-inspector-merchant.example-20260318-012005.json');
    expect(download?.type).toBe('application/json');
    expect(download?.text).not.toContain('jane.doe');
    expect(JSON.parse(download?.text ?? '')).toMatchObject({
      exportedAt: '2026-03-18T01:23:45.000Z',
      redacted: true,
      reportMetadata: {
        inspectedUrl: 'https://merchant.example/checkout?email=…',
        extensionVersion: '1.4.0',
      },
    });
  });

  it('downloads the evidence as scanned when raw evidence is included', () => {
    const browser = createFakeReportBrowser();

    exportJson(result, browser, true);

    expect(JSON.parse(browser.downloads[0]?.text ?? '')).toMatchObject({
      redacted: false,
      reportMetadata: { inspectedUrl: result.pageUrl },
    });
  });
});

describe('copyFixPrompt', () => {
  const failing = makeScanResult({
    pageUrl: 'https://merchant.example/checkout?email=jane.doe%40example.com',
    checks: [
      {
        id: 'security-https',
        category: 'security',
        severity: 'fail',
        title: 'Live environment must be served over HTTPS.',
        observed: 'https://merchant.example/checkout?email=jane.doe%40example.com',
      },
    ],
  });

  it('copies the fix prompt for the findings, redacted', async () => {
    const browser = createFakeReportBrowser();

    await copyFixPrompt(failing, browser);

    expect(browser.copied).toHaveLength(1);
    expect(browser.copied[0]).toContain('### 1. Live environment must be served over HTTPS.');
    expect(browser.copied[0]).toContain('https://merchant.example/checkout?email=…');
    expect(browser.copied[0]).not.toContain('jane.doe');
  });

  it('rejects for a scan with nothing to fix, without touching the clipboard', async () => {
    const browser = createFakeReportBrowser();

    await expect(copyFixPrompt(makeScanResult(), browser)).rejects.toThrow(
      'This scan has no findings to fix.'
    );
    expect(browser.copied).toEqual([]);
  });

  it('rejects when the clipboard cannot be written', async () => {
    const browser = createFakeReportBrowser();
    browser.failing.add('copy');

    await expect(copyFixPrompt(failing, browser)).rejects.toThrow('clipboard blocked');
  });
});
