/**
UI tests — the built popup and DevTools panel must target the inspected tab and render its scan.
*/

import { readFile } from 'node:fs/promises';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import {
  DEVTOOLS_PANEL_ICON_PATH,
  DEVTOOLS_PANEL_PAGE,
  DEVTOOLS_PANEL_TITLE,
} from '../../src/shared/constants';
import type { ScanResult } from '../../src/shared/types';
import {
  test,
  expect,
  getBadgeText,
  getStoredScanResult,
  openDevtoolsPanelFor,
  openFixture,
  openPopupFor,
  requireCheck,
} from './fixtures';

const CHECKOUT_FIXTURE = 'dummy-merchant.html?scenario=sessions-dropin';
const SCAN_TIMEOUT_MS = 15_000;
const CHECK_CATALOG_URL =
  'https://github.com/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md';

async function requireStoredResult(
  context: BrowserContext,
  extensionId: string,
  page: Page
): Promise<ScanResult> {
  const result = await getStoredScanResult(context, extensionId, page);
  if (result === null) throw new Error(`No stored scan result for ${page.url()}`);
  expect(result.pageUrl).toBe(page.url());
  return result;
}

async function expectPaddedFindingRow(row: Locator): Promise<void> {
  await row.page().mouse.move(0, 0);
  const idle = await row.evaluate((element) => getComputedStyle(element).backgroundColor);
  await row.hover();
  await expect(row).not.toHaveCSS('background-color', idle);
  await expect(row).toHaveCSS('border-radius', '6px');
  const alignment = await row.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();
    const divider = element.parentElement?.getBoundingClientRect();
    const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(element);
    return {
      left: (divider?.left ?? 0) - left,
      right: right - (divider?.right ?? 0),
      padding: [paddingInlineStart, paddingInlineEnd],
    };
  });
  expect(alignment).toEqual({ left: 6, right: 6, padding: ['6px', '6px'] });
}

test.describe('Popup', () => {
  test('shows the detected state for the inspected Adyen page', async ({
    context,
    extensionId,
  }) => {
    const page = await openFixture(context, 'adyen-merchant.html');
    await expect.poll(() => getBadgeText(context, extensionId, page)).toBe('•');

    const popup = await openPopupFor(context, extensionId, page);

    await expect(popup.getByText('Adyen checkout found on this page')).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Run scan', exact: true })).toBeEnabled();
    await expect(popup.getByText('No mounted Adyen checkout found yet')).toHaveCount(0);
  });

  test('attempts a scan of the inspected page when Adyen is not detected', async ({
    context,
    extensionId,
  }) => {
    const page = await openFixture(context, 'no-adyen.html');
    const popup = await openPopupFor(context, extensionId, page);

    await expect(popup.getByText('No mounted Adyen checkout found yet')).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Run scan', exact: true })).toHaveCount(0);

    await popup.getByRole('button', { name: 'Attempt scan', exact: true }).click();
    await expect
      .poll(
        async () => {
          const stored = await getStoredScanResult(context, extensionId, page);
          return stored?.pageUrl;
        },
        { timeout: SCAN_TIMEOUT_MS }
      )
      .toBe(page.url());

    const result = await requireStoredResult(context, extensionId, page);
    expect(requireCheck(result, 'sdk-detected').severity).toBe('notice');
    // A finished scan that saw no SDK says so, with its time and the next step.
    await expect(popup.getByRole('heading', { name: 'No Adyen Web SDK observed' })).toBeVisible();
    await expect(popup.getByText(/Scan finished .*\d\d:\d\d:\d\d/)).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Scan again', exact: true })).toBeEnabled();
    await expect(popup.getByText('Integration health')).toHaveCount(0);
    expect(await getBadgeText(context, extensionId, page)).toBe('');
  });

  test('renders health, attributes and findings after scanning the inspected page', async ({
    context,
    extensionId,
  }) => {
    const page = await openFixture(context, CHECKOUT_FIXTURE);
    await expect.poll(() => getBadgeText(context, extensionId, page)).toBe('•');
    const popup = await openPopupFor(context, extensionId, page);

    await popup.getByRole('button', { name: 'Run scan', exact: true }).click();
    await expect(popup.getByRole('button', { name: 'Re-run scan', exact: true })).toBeEnabled({
      timeout: SCAN_TIMEOUT_MS,
    });

    const result = await requireStoredResult(context, extensionId, page);
    const { score, passing, total } = result.health;
    expect(await getBadgeText(context, extensionId, page)).toBe(score.toString());
    await expect(popup.getByRole('meter', { name: 'Health score' })).toHaveAttribute(
      'aria-valuenow',
      score.toString()
    );
    await expect(popup.getByText(`${passing} of ${total} scored checks pass`)).toBeVisible();
    const scanStamp = popup.getByText(
      /^Scanned .*\d\d:\d\d:\d\d \(\d\d:\d\d:\d\d UTC\) · localhost:4321/
    );
    await expect(scanStamp).toHaveCount(0);
    await expect(popup.getByText('Implementation attributes')).toHaveCount(0);
    await expect(popup.getByRole('link', { name: 'security-csp-present' })).toHaveCount(0);
    const cspFinding = requireCheck(result, 'security-csp-present');
    expect(cspFinding.severity).toBe('warn');
    const warnings = popup.locator('summary', { hasText: 'Warning' }).first();
    await expectPaddedFindingRow(warnings);
    await expectPaddedFindingRow(
      popup.getByRole('button', { name: cspFinding.title, exact: true })
    );

    await popup.getByRole('button', { name: 'Settings' }).click();
    await popup.getByRole('radio', { name: /^Detailed/ }).check();
    await popup.getByRole('button', { name: 'Back' }).click();
    await expect(scanStamp).toBeVisible();
    await expect(popup.getByText('Implementation attributes')).toBeVisible();
    await expect(popup.getByText('6.31.0', { exact: true })).toBeVisible();
    await expect(popup.getByText('Sessions', { exact: true })).toBeVisible();
    await expect(popup.getByText('Drop-in', { exact: true })).toBeVisible();

    const assessment = popup.locator('summary', { hasText: 'Standard Drop-in frontend criteria' });
    const checklist = popup.getByRole('link', { name: 'Standard integration checklist' });
    await expect(checklist).toBeHidden();
    await assessment.press('Enter');
    await expect(checklist).toBeVisible();
    await assessment.press('Enter');

    const warningCount = result.checks.filter((check) => check.severity === 'warn').length;
    await expect(warnings).toContainText(warningCount.toString());
    const issue = popup.getByText(cspFinding.title, { exact: true });
    await expect(warnings.locator('..')).toHaveAttribute('open', '');
    await expect(issue).toBeVisible();
    await expectPaddedFindingRow(issue);
    await issue.press('Enter');
    await expect(issue).toBeFocused();
    await expect(issue).toHaveCSS('outline-style', 'solid');
    await expect(issue).toHaveCSS('outline-offset', '-2px');
    await expect(
      issue.locator('..').getByRole('link', { name: 'Read Adyen documentation' })
    ).toBeVisible();
    const rule = issue.locator('..').getByRole('link', { name: 'security-csp-present' });
    await expect(rule).toHaveAttribute('href', `${CHECK_CATALOG_URL}#security-csp-present`);

    const bounds = await popup.getByRole('main').boundingBox();
    expect(bounds?.width).toBe(380);
    expect(bounds?.height).toBeLessThanOrEqual(600);
    const openReport = popup.getByRole('button', { name: 'Open full report', exact: true });
    await expect(openReport).toBeVisible();
    await popup.setViewportSize({ width: 320, height: 420 });
    await expect.poll(() => popup.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await expect(openReport).toBeInViewport({ ratio: 1 });
    await expect(openReport).toHaveCSS('height', '36px');

    // Keep the browser test offline; the catalog test checks the real heading and source link.
    await context.route(CHECK_CATALOG_URL, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Check catalog</title>' })
    );
    const catalogOpened = context.waitForEvent('page');
    await rule.click();
    const catalog = await catalogOpened;
    await expect(catalog).toHaveURL(`${CHECK_CATALOG_URL}#security-csp-present`);
  });
});

test.describe('DevTools panel', () => {
  test('DevTools page registers the Adyen Inspector panel', async ({ context, extensionId }) => {
    const devtoolsPage = await context.newPage();
    await devtoolsPage.addInitScript(() => {
      Object.assign(chrome, {
        devtools: {
          panels: {
            create: (title: string, iconPath: string, pagePath: string): void => {
              Object.assign(globalThis, { registeredPanel: { title, iconPath, pagePath } });
            },
          },
        },
      });
    });
    await devtoolsPage.goto(`chrome-extension://${extensionId}/devtools/devtools.html`);

    await expect
      .poll(() =>
        devtoolsPage.evaluate(
          () => (globalThis as { registeredPanel?: unknown }).registeredPanel ?? null
        )
      )
      .toEqual({
        title: DEVTOOLS_PANEL_TITLE,
        iconPath: DEVTOOLS_PANEL_ICON_PATH,
        pagePath: DEVTOOLS_PANEL_PAGE,
      });
  });

  test('renders scan findings for the inspected tab across panel tabs', async ({
    context,
    extensionId,
  }) => {
    const page = await openFixture(context, CHECKOUT_FIXTURE);
    const panel = await openDevtoolsPanelFor(context, extensionId, page);

    await expect(
      panel.getByRole('heading', { name: 'Adyen checkout found on this page' })
    ).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Open full report' })).toBeDisabled();
    await expect(panel.getByRole('button', { name: 'Export JSON' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Run scan', exact: true }).first().click();
    await expect(panel.getByRole('button', { name: 'Re-run scan', exact: true })).toBeEnabled({
      timeout: SCAN_TIMEOUT_MS,
    });

    const result = await requireStoredResult(context, extensionId, page);
    const { score, passing, total } = result.health;
    await expect(panel.getByText(`${passing} of ${total} scored checks pass`)).toBeVisible();
    await expect(panel.getByRole('meter', { name: 'Health score' })).toHaveAttribute(
      'aria-valuenow',
      score.toString()
    );
    await expect(
      panel.getByText(/^Scanned .*\d\d:\d\d:\d\d \(\d\d:\d\d:\d\d UTC\) · localhost:4321/)
    ).toBeVisible();
    await expect(panel.getByText('Implementation attributes')).toBeVisible();

    await panel.getByRole('tab', { name: 'Overview', exact: true }).press('ArrowRight');
    await expect(panel.getByRole('tab', { name: 'Best practices' })).toBeFocused();
    await expect(
      panel
        .getByRole('table', { name: 'Successful checks' })
        .getByRole('link', { name: 'env-not-iframe' })
    ).toHaveAttribute('href', `${CHECK_CATALOG_URL}#env-not-iframe`);
    await panel.setViewportSize({ width: 480, height: 340 });
    const tabPanel = panel.getByRole('tabpanel');
    const previousScroll = await tabPanel.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(previousScroll).toBeGreaterThan(0);
    await panel.getByRole('tab', { name: 'Best practices' }).press('ArrowRight');
    expect(await tabPanel.evaluate((element) => element.scrollTop)).toBe(0);
    const cspFinding = requireCheck(result, 'security-csp-present');
    await expect(panel.getByText(cspFinding.title, { exact: true })).toBeVisible();
    await expect(panel.getByRole('link', { name: 'security-csp-present' })).toHaveAttribute(
      'href',
      `${CHECK_CATALOG_URL}#security-csp-present`
    );

    await panel.getByRole('tab', { name: 'Skipped checks', exact: true }).click();
    const skippedFinding = requireCheck(result, 'auth-client-key-rejected');
    expect(skippedFinding).toMatchObject({ severity: 'skip', unverified: true });
    await expect(
      panel
        .getByRole('table', { name: 'Checks that could not be verified' })
        .getByText(skippedFinding.title, { exact: true })
    ).toBeVisible();
    await expect(panel.getByRole('link', { name: 'auth-client-key-rejected' })).toHaveAttribute(
      'href',
      `${CHECK_CATALOG_URL}#auth-client-key-rejected`
    );

    await panel.getByRole('tab', { name: 'Extracted config', exact: true }).click();
    await expect(panel.locator('pre').first()).toContainText('"clientKey": "test_dummy"');
    await expect(panel.getByLabel('Include raw evidence')).toHaveCount(0);
    const downloaded = panel.waitForEvent('download');
    await panel.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloaded;
    expect(await readFile(await download.path(), 'utf8')).toContain('"clientKey": "test_dummy"');
  });

  test('copies a redacted fix prompt for the findings of the inspected tab', async ({
    context,
    extensionId,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await openFixture(context, 'dummy-merchant.html?scenario=advanced-components');
    const panel = await openDevtoolsPanelFor(context, extensionId, page);
    const copy = panel.getByRole('button', { name: 'Copy fix prompt' });

    await expect(copy).toBeDisabled();
    await panel.getByRole('button', { name: 'Run scan', exact: true }).first().click();
    await expect(copy).toBeEnabled({ timeout: SCAN_TIMEOUT_MS });
    const result = await requireStoredResult(context, extensionId, page);
    const finding = requireCheck(result, 'callback-on-submit');

    await copy.click();
    await expect(panel.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    const prompt = await panel.evaluate(() => navigator.clipboard.readText());

    expect(prompt.startsWith('# Fix Adyen Web integration findings')).toBe(true);
    expect(prompt).toContain('## Confirmed findings');
    expect(prompt).toContain(`. ${finding.title}\n\`callback-on-submit\``);
    expect(prompt).toContain('- Page: localhost:4321/dummy-merchant.html');
    expect(prompt).not.toContain('scenario=advanced-components');
    expect(prompt).not.toContain('test_dummy');
  });
});

test('opens the full report at the finding selected in the popup', async ({
  context,
  extensionId,
}) => {
  const page = await openFixture(context, 'dummy-merchant.html?scenario=advanced-components');
  const popup = await openPopupFor(context, extensionId, page);
  await popup.getByRole('button', { name: 'Run scan', exact: true }).click();
  await expect(popup.getByRole('button', { name: 'Open full report' })).toBeVisible({
    timeout: SCAN_TIMEOUT_MS,
  });
  const result = await requireStoredResult(context, extensionId, page);
  const finding = requireCheck(result, 'callback-on-submit');

  const reportOpened = context.waitForEvent('page');
  await popup.getByRole('button', { name: finding.title, exact: true }).click();
  const report = await reportOpened;

  const row = report.locator('#finding-callback-on-submit');
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await expect(row).toContainText(finding.title);
});

test('opens the full report, filters findings and exports at narrow widths', async ({
  context,
  extensionId,
}, testInfo) => {
  const page = await openFixture(context, 'dummy-merchant.html?scenario=advanced-components');
  await expect.poll(() => getBadgeText(context, extensionId, page)).toBe('•');
  const popup = await openPopupFor(context, extensionId, page);
  const panel = await openDevtoolsPanelFor(context, extensionId, page);

  await popup.getByRole('button', { name: 'Settings' }).click();
  await popup.getByRole('radio', { name: 'Match system' }).press('ArrowRight');
  await popup.getByRole('radio', { name: 'Light', exact: true }).press('ArrowRight');
  await expect(popup.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'dark');
  await popup.getByRole('radio', { name: /^Detailed/ }).check();
  await popup.getByRole('button', { name: 'Back' }).click();
  await expect(popup.getByRole('button', { name: 'Settings' })).toBeFocused();
  const reopened = await openPopupFor(context, extensionId, page);
  await expect(reopened.locator('html')).toHaveAttribute('data-theme', 'dark');

  await reopened.getByRole('button', { name: 'Run scan', exact: true }).click();
  await expect(reopened.getByRole('button', { name: 'Open full report' })).toBeVisible({
    timeout: SCAN_TIMEOUT_MS,
  });
  await expect(reopened.getByRole('heading', { name: 'Implementation attributes' })).toBeAttached();

  await context.addInitScript(() => {
    Object.assign(globalThis, {
      print: (): void => {
        document.documentElement.dataset['printRequested'] = 'true';
      },
    });
  });
  const reportOpened = context.waitForEvent('page');
  await reopened.getByRole('button', { name: 'Open full report' }).click();
  const report = await reportOpened;
  await expect(report.getByRole('heading', { name: 'Integration health report' })).toBeVisible();
  await expect(report.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(report.locator('html')).not.toHaveAttribute('data-print-requested');
  const surfaceColor = (): Promise<string> =>
    report
      .locator('body')
      .evaluate((body) => getComputedStyle(body).getPropertyValue('--color-surface'));
  const darkSurface = await surfaceColor();
  expect(darkSurface).not.toBe('');

  await report.setViewportSize({ width: 375, height: 720 });
  await expect.poll(() => report.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  const findings = report.getByRole('region', { name: 'Findings', exact: true });
  const warningRows = findings.locator('li[data-status="warn"]');
  const failRows = findings.locator('li[data-status="fail"]');
  const improveRows = findings.locator('li[data-status="improve"]');
  const rule = findings.getByRole('link', { name: 'security-csp-present' });
  await expect(rule).toHaveAttribute('href', `${CHECK_CATALOG_URL}#security-csp-present`);
  await expect(warningRows.first()).toBeVisible();
  await expect(failRows.first()).toBeVisible();
  await findings.getByRole('button', { name: /^Improve/ }).click();
  await expect(improveRows.first()).toBeVisible();
  await expect(warningRows.first()).toBeHidden();
  await expect(failRows.first()).toBeHidden();
  await expect(rule).toBeHidden();

  const downloaded = report.waitForEvent('download');
  await report.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toMatch(
    /^adyen-inspector-localhost-4321-\d{8}-\d{6}\.json$/
  );
  expect(await readFile(await download.path(), 'utf8')).toContain('"clientKey": "test_dummy"');
  await expect(report.getByLabel('Include raw evidence')).toHaveCount(0);
  await expect(report.getByText('"clientKey": "test_dummy"')).toBeVisible();
  // The fix prompt is previewed as it will be copied, and stays redacted.
  const promptPreview = report.locator('details', { hasText: 'Fix prompt for a coding agent' });
  await expect(report.getByRole('button', { name: 'Copy fix prompt' })).toBeEnabled();
  await promptPreview.locator('summary').click();
  await expect(promptPreview.locator('pre')).toContainText('# Fix Adyen Web integration findings');
  await expect(promptPreview.locator('pre')).not.toContainText('test_dummy');
  // A reload shows the report again instead of losing it.
  await report.reload();
  await expect(report.getByRole('heading', { name: 'Integration health report' })).toBeVisible();
  await report.getByRole('button', { name: 'Export PDF' }).click();
  await expect(report.locator('html')).toHaveAttribute('data-print-requested', 'true');

  await report.emulateMedia({ media: 'print' });
  expect(await surfaceColor()).not.toBe(darkSurface);
  await expect(report.getByRole('button', { name: 'Export PDF' })).toBeHidden();
  await expect(report.getByText('Fix prompt for a coding agent')).toBeHidden();
  await expect(warningRows.first()).toBeVisible();
  await expect(failRows.first()).toBeVisible();
  await expect(rule).toBeVisible();
  await expect(report.getByText('SDK Metadata', { exact: true })).toBeVisible();
  await expect(report.getByText('"clientKey": "test_dummy"')).toBeVisible();
  const pdf = await report.pdf({
    path: testInfo.outputPath('integration-report.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

  const panelReportOpened = context.waitForEvent('page');
  await panel.getByRole('button', { name: 'Open full report' }).click();
  const panelReport = await panelReportOpened;
  await expect(
    panelReport.getByRole('heading', { name: 'Integration health report' })
  ).toBeVisible();
  await expect(panelReport.locator('html')).not.toHaveAttribute('data-print-requested');
});
