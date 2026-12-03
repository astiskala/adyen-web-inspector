/**
Report export — how a scan result leaves the extension. The report handoff
stores the result under a one-time token, opens the report page, and lets
that page take the result out of shared storage exactly once; the page keeps
it for its own tab, so a reload shows the report again. The JSON export
downloads the report data. Exports are redacted for sharing unless the user
asks for the raw evidence; the fix prompt, which is copied for a coding
agent, is always redacted. Views and the report page reach the browser only
through a `ReportBrowser`: Chrome in production, in memory in tests.
*/

import { describeBrowser, exportFileStem, type ReportMetadata } from './export-metadata.js';
import { buildJsonExport } from './export-json.js';
import { redactScanResult } from './export-redaction.js';
import { buildFixPrompt } from './fix-prompt.js';
import type { CheckId, ScanResult } from './types.js';
import { isScanResult } from './utilities.js';

const REPORT_STORAGE_PREFIX = 'pdf-report:';
/**
Extension page that renders and prints the report.
*/
const REPORT_PAGE_PATH = 'report/report.html';
const REPORT_TOKEN_PARAM = 'token';
const FINDING_PARAM = 'finding';
const MESSAGES = {
  missingToken: 'The request was missing its report token. Open the report from a scan result.',
  unavailable: 'The export data was unavailable. Please rerun the scan and try again.',
} as const;

/**
Everything report export needs from the browser.
*/
export interface ReportBrowser {
  /**
  Writes session-scoped values that another extension page can read.
  */
  readonly write: (items: Readonly<Record<string, unknown>>) => Promise<void>;
  /**
  Reads a session-scoped value; resolves undefined when it is missing.
  */
  readonly read: (key: string) => Promise<unknown>;
  readonly remove: (key: string) => Promise<void>;
  /**
  Keeps a value for this tab only, until the tab closes; a value that cannot be kept is dropped.
  */
  readonly keep: (key: string, value: unknown) => void;
  /**
  Reads a value this tab kept; undefined when there is none.
  */
  readonly recall: (key: string) => unknown;
  /**
  Opens an extension page, with query parameters, in a new tab.
  */
  readonly openExtensionPage: (
    path: string,
    parameters: Readonly<Record<string, string>>
  ) => Promise<void>;
  /**
  Saves text as a downloaded file.
  */
  readonly download: (filename: string, text: string, type: string) => void;
  /**
  Puts text on the clipboard; rejects when the browser does not allow it.
  */
  readonly copy: (text: string) => Promise<void>;
  readonly newToken: () => string;
  /**
  Current time in Unix milliseconds.
  */
  readonly now: () => number;
  /**
  The extension's version, or Unknown when it cannot be read.
  */
  readonly extensionVersion: () => string;
}

/**
What the report page shows: the scan result with who exported it, or why it cannot.
*/
type OpenedReport =
  | {
      readonly result: ScanResult;
      readonly metadata: ReportMetadata;
      readonly printOnOpen: boolean;
      /**
      True when the report opens with the raw evidence instead of the redacted view.
      */
      readonly raw: boolean;
      /**
      The finding the report opens at, when the user followed one.
      */
      readonly finding: string | null;
    }
  | { readonly error: string };

function storageKey(token: string): string {
  return `${REPORT_STORAGE_PREFIX}${token}`;
}

function reportMetadata(browser: ReportBrowser): ReportMetadata {
  return { extensionVersion: browser.extensionVersion(), browser: describeBrowser() };
}

interface ReportOptions {
  /**
  Opens the browser's print dialog once the report has rendered.
  */
  readonly print?: boolean;
  /**
  Opens the report with the raw evidence instead of the redacted view.
  */
  readonly raw?: boolean;
  /**
  Opens the report at this finding.
  */
  readonly finding?: CheckId;
}

/**
Hands the result to a new report tab, which renders it and optionally prints it
independently of the popup or DevTools lifecycle. The handoff is removed
again when the tab cannot be opened.
*/
export async function openReport(
  result: ScanResult,
  browser: ReportBrowser,
  { print = false, raw = false, finding }: ReportOptions = {}
): Promise<void> {
  const token = browser.newToken();
  const key = storageKey(token);
  await browser.write({ [key]: result });
  try {
    await browser.openExtensionPage(REPORT_PAGE_PATH, {
      [REPORT_TOKEN_PARAM]: token,
      ...(print && { print: '1' }),
      ...(raw && { raw: '1' }),
      ...(finding !== undefined && { [FINDING_PARAM]: finding }),
    });
  } catch (error: unknown) {
    await Promise.allSettled([browser.remove(key)]);
    throw error;
  }
}

/**
Takes the handed-over result out of shared storage, once, and keeps it for this tab.
*/
async function takeHandoff(key: string, browser: ReportBrowser): Promise<unknown> {
  const [stored] = await Promise.allSettled([browser.read(key)]);
  await Promise.allSettled([browser.remove(key)]);
  if (stored.status === 'rejected' || !isScanResult(stored.value)) return undefined;
  browser.keep(key, stored.value);
  return stored.value;
}

/**
Reads the result handed to the report page at this URL, with the metadata the
report prints. The first read takes it out of shared storage; a reload of the
same tab reads the copy the tab kept. Storage failures read as unavailable data.
*/
export async function takeReport(url: string, browser: ReportBrowser): Promise<OpenedReport> {
  const parameters = new URL(url).searchParams;
  const token = parameters.get(REPORT_TOKEN_PARAM);
  if (token === null || token === '') return { error: MESSAGES.missingToken };
  const key = storageKey(token);
  const kept = browser.recall(key);
  const result = isScanResult(kept) ? kept : await takeHandoff(key, browser);
  return isScanResult(result)
    ? {
        result,
        metadata: reportMetadata(browser),
        printOnOpen: parameters.get('print') === '1',
        raw: parameters.get('raw') === '1',
        finding: parameters.get(FINDING_PARAM),
      }
    : { error: MESSAGES.unavailable };
}

/**
Downloads the JSON report built from the same sections as the PDF report,
redacted for sharing unless `isRaw` asks for the evidence as scanned.
*/
export function exportJson(result: ScanResult, browser: ReportBrowser, isRaw = false): void {
  const data = buildJsonExport(
    isRaw ? result : redactScanResult(result),
    reportMetadata(browser),
    new Date(browser.now()).toISOString(),
    !isRaw
  );
  browser.download(
    `${exportFileStem(result)}.json`,
    JSON.stringify(data, null, 2),
    'application/json'
  );
}

/**
Copies the fix prompt for the result's findings to the clipboard. Rejects
when the scan has nothing to fix or the clipboard cannot be written.
*/
export async function copyFixPrompt(result: ScanResult, browser: ReportBrowser): Promise<void> {
  const prompt = buildFixPrompt(result);
  if (prompt === null) throw new Error('This scan has no findings to fix.');
  await browser.copy(prompt);
}
