import { h, render } from 'preact';
import '../shared/base.css';
import { chromeReportBrowser } from '../popup/components/chrome-report-browser.js';
import { reportTitle } from '../shared/export-metadata.js';
import { copyFixPrompt, exportJson, takeReport } from '../shared/report-export.js';
import type { ScanResult } from '../shared/types.js';
import { Report } from './Report.js';

function showError(message: string): void {
  document.title = 'Adyen Web Inspector - Report unavailable';
  document.body.replaceChildren();
  render(
    h(
      'main',
      { class: 'reportMessage' },
      h('h1', null, 'Unable to open the report'),
      h('p', { role: 'alert' }, message)
    ),
    document.body
  );
}

async function copyPrompt(result: ScanResult): Promise<void> {
  await copyFixPrompt(result, chromeReportBrowser);
}

function triggerPrint(): void {
  globalThis.requestAnimationFrame(() => {
    globalThis.requestAnimationFrame(() => {
      globalThis.focus();
      globalThis.print();
    });
  });
}

/**
Opens the report at the finding the reader followed from the popup.
*/
function showFinding(id: string): void {
  const row = document.querySelector<HTMLElement>(`[id="finding-${CSS.escape(id)}"]`);
  row?.scrollIntoView({ block: 'center' });
  row?.focus({ preventScroll: true });
}

try {
  const report = await takeReport(globalThis.location.href, chromeReportBrowser);
  if ('error' in report) {
    showError(report.error);
  } else {
    const { result, metadata, printOnOpen, raw, finding } = report;
    document.body.replaceChildren();
    render(
      h(Report, {
        result,
        metadata,
        initialRaw: raw,
        onExportJson: (isRaw: boolean) => {
          exportJson(result, chromeReportBrowser, isRaw);
        },
        onExportPdf: triggerPrint,
        onCopyFixPrompt: copyPrompt,
      }),
      document.body
    );
    document.title = reportTitle(result);
    if (finding !== null) showFinding(finding);
    if (printOnOpen) triggerPrint();
  }
} catch {
  showError('An unexpected error occurred while building the report.');
}
