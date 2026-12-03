import type { JSX, TargetedKeyboardEvent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { chromeTabStateClient } from '../../popup/components/chrome-tab-state-client.js';
import {
  scanButtonLabel,
  useScanLifecycle,
  type ScanLifecycle,
} from '../../popup/components/useScanLifecycle.js';
import { chromeReportBrowser } from '../../popup/components/chrome-report-browser.js';
import { EmptyState } from '../../popup/components/EmptyState.js';
import { FixPromptButton } from '../../popup/components/FixPromptButton.js';
import { VersionOutdated } from '../../popup/components/VersionOutdated.js';
import { InspectorIcon } from '../../popup/components/InspectorIcon.js';
import { describeFindings, HealthTier } from '../../popup/components/HealthScore.js';
import { ScanStamp } from '../../popup/components/ScanStamp.js';
import { useTheme } from '../../popup/components/useTheme.js';
import { formatScannedAt } from '../../shared/export-metadata.js';
import { compareScans, sdkNotDetectedGuidance } from '../../shared/export-report.js';
import { describeScanFailure } from '../../shared/messages.js';
import { copyFixPrompt, exportJson, openReport } from '../../shared/report-export.js';
import type { ScanResult } from '../../shared/types.js';
import { describeError } from '../../shared/utilities.js';
import {
  OverviewTab,
  BestPracticesTab,
  SecurityTab,
  NetworkTab,
  RawConfigTab,
  SkippedChecksTab,
  type EvidenceTab,
} from './tabs.js';
import { WalletsTab } from './WalletsTab.js';
import styles from './panel.module.css';
import { cssModule } from '../../popup/components/css-module.js';

const s = cssModule(styles);

const TABS = [
  'Overview',
  'Best practices',
  'Security',
  'Skipped checks',
  'Network',
  'Extracted config',
  'Wallets',
] as const;
type TabName = (typeof TABS)[number];
type ScanTabName = Exclude<TabName, 'Wallets'>;
const CONTEXT_INVALIDATED_ERROR_TEXT = 'Extension context invalidated';
const CONTEXT_INVALIDATED_UI_MESSAGE =
  'Extension context is invalidated. Reload the extension and reopen the Adyen Inspector panel.';
const RUNTIME_ERROR_UI_MESSAGE = 'Unable to communicate with the extension runtime.';

function getInspectedTabId(): number {
  // chrome.devtools.inspectedWindow.tabId is synchronous and throws only if context is invalidated
  // Synchronous context invalidation is handled by the scan lifecycle module.
  return chrome.devtools.inspectedWindow.tabId;
}

const inspectedTab = { getTabId: getInspectedTabId } as const;

async function copyPrompt(result: ScanResult): Promise<void> {
  await copyFixPrompt(result, chromeReportBrowser);
}

function isContextInvalidated(error: unknown): boolean {
  return describeError(error).includes(CONTEXT_INVALIDATED_ERROR_TEXT);
}

interface PanelFailure {
  readonly message: string;
  /**
  The raw error, for the developer who needs it.
  */
  readonly details: string | null;
}

function describePanelFailure(error: NonNullable<ScanLifecycle['error']>): PanelFailure {
  if (error.kind === 'scan') return describeScanFailure(error.message);
  if (error.kind === 'tab') return { message: RUNTIME_ERROR_UI_MESSAGE, details: null };
  if (isContextInvalidated(error.cause)) {
    return { message: CONTEXT_INVALIDATED_UI_MESSAGE, details: null };
  }
  return {
    message:
      error.kind === 'request'
        ? 'Unable to start scan. Try reloading the page.'
        : RUNTIME_ERROR_UI_MESSAGE,
    details: null,
  };
}

/**
Compares the result with the previous scan the panel saw, which outlives the
navigation that clears the tab's stored result, so a fix can be confirmed
after a reload. Null until the same page has been scanned twice.
*/
function useScanComparison(result: ScanResult | null): ReturnType<typeof compareScans> {
  const [scans, setScans] = useState<{
    readonly previous: ScanResult | null;
    readonly latest: ScanResult | null;
  }>({ previous: null, latest: null });

  useEffect(() => {
    if (result === null) return;
    setScans((known) =>
      known.latest?.scannedAt === result.scannedAt
        ? known
        : { previous: known.latest, latest: result }
    );
  }, [result]);

  return result !== null && scans.previous !== null && scans.latest?.scannedAt === result.scannedAt
    ? compareScans(scans.previous, result)
    : null;
}

const TAB_KEYS: Readonly<Record<string, (index: number) => number>> = {
  ArrowRight: (index) => (index + 1) % TABS.length,
  ArrowLeft: (index) => (index - 1 + TABS.length) % TABS.length,
  Home: () => 0,
  End: () => TABS.length - 1,
};

function tabId(tab: TabName): string {
  return `tab-${tab.toLowerCase().replaceAll(' ', '-')}`;
}

/**
The tab an arrow, Home, or End key moves to from the active tab, as in the WAI-ARIA tabs pattern.
*/
function tabForKey(activeTab: TabName, key: string): TabName | undefined {
  const move = TAB_KEYS[key];
  return move === undefined ? undefined : TABS[move(TABS.indexOf(activeTab))];
}

interface TabProperties {
  readonly activeTab: ScanTabName;
  readonly result: ScanResult;
  readonly comparison: ReturnType<typeof compareScans>;
  readonly onViewEvidence: (tab: EvidenceTab) => void;
}

function ScanTab({ activeTab, result, comparison, onViewEvidence }: TabProperties): JSX.Element {
  if (activeTab === 'Overview') return <OverviewTab result={result} comparison={comparison} />;
  if (activeTab === 'Best practices') {
    return <BestPracticesTab result={result} onViewEvidence={onViewEvidence} />;
  }
  if (activeTab === 'Security') {
    return <SecurityTab result={result} onViewEvidence={onViewEvidence} />;
  }
  if (activeTab === 'Network') return <NetworkTab result={result} />;
  return activeTab === 'Extracted config' ? (
    <RawConfigTab result={result} />
  ) : (
    <SkippedChecksTab result={result} />
  );
}

function PanelState({ session }: { readonly session: ScanLifecycle }): JSX.Element {
  const { loading, scanning, error, checkoutActivity, result, scan } = session;
  if (loading) return <EmptyState icon="spinner" title="Loading…" />;
  if (scanning) {
    return (
      <EmptyState icon="spinner" title="Scanning this page…">
        This usually takes a few seconds.
      </EmptyState>
    );
  }
  if (error !== null) {
    const { message, details } = describePanelFailure(error);
    return (
      <EmptyState
        icon="fail"
        tone="fail"
        title="Scan failed"
        scanAction={{ label: 'Try again', onScan: scan }}
      >
        {message}
        {details !== null && (
          <details class={s('errorDetails')}>
            <summary>Details</summary>
            <code>{details}</code>
          </details>
        )}
      </EmptyState>
    );
  }
  if (result?.sdkSupport.status === 'unsupported') {
    return <VersionOutdated version={result.sdkSupport.version} />;
  }
  if (result !== null) {
    return (
      <EmptyState
        icon="search"
        title="No Adyen Web SDK observed"
        scanAction={{ label: 'Scan again', onScan: scan }}
      >
        Scan finished {formatScannedAt(result.scannedAt)}.{' '}
        {sdkNotDetectedGuidance(result)?.remediation}
      </EmptyState>
    );
  }
  if (checkoutActivity.detected) {
    return (
      <EmptyState
        icon="scan"
        title="Adyen checkout found on this page"
        scanAction={{ label: 'Run scan', onScan: scan }}
      >
        Nothing has been checked yet. Run a scan to inspect this page.
      </EmptyState>
    );
  }

  return (
    <EmptyState
      icon="search"
      title="No mounted Adyen checkout found yet"
      scanAction={{ label: 'Attempt scan', hint: 'Scan anyway?', onScan: scan }}
    >
      Open the payment step so the payment form is visible, then scan. If this tab was open before
      the extension was installed, reload it first.
    </EmptyState>
  );
}

interface ToolbarProperties {
  /**
  The result the panel shows, or null while there is none to export.
  */
  readonly result: ScanResult | null;
  readonly scanning: boolean;
  readonly onScan: () => void;
  /**
  Told whether the latest attempt to open the report failed.
  */
  readonly onReportFailed: (hasFailed: boolean) => void;
}

/**
The scan and export actions, and the line that says which scan the panel shows.
*/
function PanelToolbar({
  result,
  scanning,
  onScan,
  onReportFailed,
}: ToolbarProperties): JSX.Element {
  const [isRaw, setIsRaw] = useState(false);
  const scanIcon = result === null ? 'scan' : 'retry';

  function reportAction(mode: 'view' | 'print'): (() => void) | undefined {
    if (result === null) return undefined;
    return () => {
      onReportFailed(false);
      void openReport(result, chromeReportBrowser, { print: mode === 'print', raw: isRaw }).catch(
        () => {
          onReportFailed(true);
        }
      );
    };
  }

  return (
    <>
      <div class={s('toolbar')}>
        <button class="btn btnPrimary" onClick={onScan} disabled={scanning}>
          <InspectorIcon name={scanning ? 'spinner' : scanIcon} />
          {scanButtonLabel({ scanning, result })}
        </button>
        <button class="btn" onClick={reportAction('view')} disabled={result === null}>
          Open full report <InspectorIcon name="external" />
        </button>
        <button
          class="btn"
          onClick={
            result === null
              ? undefined
              : (): void => {
                  exportJson(result, chromeReportBrowser, isRaw);
                }
          }
          disabled={result === null}
        >
          <InspectorIcon name="download" /> Export JSON
        </button>
        <button class="btn" onClick={reportAction('print')} disabled={result === null}>
          <InspectorIcon name="download" /> Export PDF
        </button>
        <label class={s('rawToggle')}>
          <input
            type="checkbox"
            checked={isRaw}
            disabled={result === null}
            onChange={(event) => {
              setIsRaw(event.currentTarget.checked);
            }}
          />
          <span>Include raw evidence</span>
        </label>
        <FixPromptButton key={result?.scannedAt} result={result} onCopy={copyPrompt} />
        {result?.attributes.checkoutActivity === true && (
          <div class={s('toolbarScore')}>
            <HealthTier tier={result.health.tier} />
            <span>{describeFindings(result)}</span>
          </div>
        )}
      </div>
      <div class={s('scanLine')}>
        {result === null ? (
          <p class="scanStamp">No scan result for this page yet.</p>
        ) : (
          <ScanStamp result={result} />
        )}
        <p class="scanStamp">
          Exports redact URL query values, the client key, and callback source unless raw evidence
          is included. The fix prompt is always redacted.
        </p>
      </div>
    </>
  );
}

/**
DevTools panel root that coordinates scan lifecycle, exports, and tab views.
*/
export function Panel(): JSX.Element {
  const [activeTab, setActiveTab] = useState<TabName>('Overview');
  const [reportFailed, setReportFailed] = useState(false);
  useTheme();
  const session = useScanLifecycle(inspectedTab, chromeTabStateClient);
  const { result, scanning, error, scan } = session;
  const isAvailable =
    result?.sdkPresence.detected === true &&
    result.sdkSupport.status !== 'unsupported' &&
    !scanning &&
    error === null;
  const shown = isAvailable ? result : null;
  const comparison = useScanComparison(shown);

  function selectTabByKey(event: TargetedKeyboardEvent<HTMLDivElement>): void {
    const next = tabForKey(activeTab, event.key);
    if (next === undefined) return;
    event.preventDefault();
    setActiveTab(next);
    event.currentTarget.querySelector<HTMLElement>(`#${tabId(next)}`)?.focus();
  }

  return (
    <main class={s('panelRoot')}>
      <PanelToolbar
        result={shown}
        scanning={scanning}
        onScan={scan}
        onReportFailed={setReportFailed}
      />
      {reportFailed && (
        <p class={s('errorBanner')} data-tone="fail" role="alert">
          Could not open the report. Try again.
        </p>
      )}
      <div
        class={s('tabBar')}
        role="tablist"
        aria-label="Scan result sections"
        onKeyDown={selectTabByKey}
      >
        {TABS.map((tab) => {
          const isActive = tab === activeTab;
          return (
            <button
              key={tab}
              id={tabId(tab)}
              role="tab"
              aria-selected={isActive}
              aria-controls="tab-panel"
              tabIndex={isActive ? 0 : -1}
              class={isActive ? `${s('tab')} ${s('tabActive')}` : s('tab')}
              onClick={() => {
                setActiveTab(tab);
              }}
            >
              {tab}
            </button>
          );
        })}
      </div>
      <div
        key={activeTab}
        class={s('tabPanel')}
        role="tabpanel"
        id="tab-panel"
        tabIndex={0}
        aria-labelledby={tabId(activeTab)}
      >
        {activeTab === 'Wallets' && <WalletsTab />}
        {activeTab !== 'Wallets' &&
          (shown === null ? (
            <PanelState session={session} />
          ) : (
            <ScanTab
              activeTab={activeTab}
              result={shown}
              comparison={comparison}
              onViewEvidence={setActiveTab}
            />
          ))}
      </div>
    </main>
  );
}
