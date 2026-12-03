import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { formatScannedAt, type ReportMetadata } from '../shared/export-metadata.js';
import {
  buildFindingProjection,
  buildRawConfigSections,
  describeScan,
  ISSUE_STATUSES,
  listIssues,
  summarizeCoverage,
  type FindingStatus,
  type IssueGroup,
  type IssueRow,
} from '../shared/export-report.js';
import { redactScanResult } from '../shared/export-redaction.js';
import { buildFixPrompt } from '../shared/fix-prompt.js';
import type { ScanResult } from '../shared/types.js';
import { InspectorBrand } from '../popup/components/InspectorBrand.js';
import { InspectorIcon } from '../popup/components/InspectorIcon.js';
import { HealthScore } from '../popup/components/HealthScore.js';
import { StandardComplianceBadge } from '../popup/components/StandardComplianceBadge.js';
import { IdentityCard } from '../popup/components/IdentityCard.js';
import { VersionOutdated } from '../popup/components/VersionOutdated.js';
import { CodeSection } from '../popup/components/CodeSection.js';
import { FixPromptButton } from '../popup/components/FixPromptButton.js';
import {
  DocumentHeadersGrid,
  FindingGrid,
  NetworkGrid,
  ObservationGrid,
  SkippedGrid,
  SuccessGrid,
} from '../popup/components/ScanTables.js';
import { StatusTag } from '../popup/components/StatusTag.js';
import { cssModule } from '../popup/components/css-module.js';
import { useTheme } from '../popup/components/useTheme.js';
import styles from './Report.module.css';

const s = cssModule(styles);
type Filter = 'all' | FindingStatus;
const FIX_FIRST_LIMIT = 3;
const INDEPENDENCE_NOTE =
  'Adyen Web Inspector is an independent tool and not an official Adyen product.';

interface Properties {
  readonly result: ScanResult;
  readonly metadata: ReportMetadata;
  /**
  Opens the report with the raw evidence instead of the redacted view.
  */
  readonly initialRaw?: boolean;
  /**
  Exports the JSON report; `isRaw` is the report's current evidence setting.
  */
  readonly onExportJson: (isRaw: boolean) => void;
  readonly onExportPdf: () => void;
  /**
  Copies the fix prompt for the result; rejects when it cannot.
  */
  readonly onCopyFixPrompt: (result: ScanResult) => Promise<void>;
}

function ReportMetadataBlock({
  result,
  metadata,
}: {
  readonly result: ScanResult;
  readonly metadata: ReportMetadata;
}): JSX.Element {
  return (
    <>
      <h1>Integration health report</h1>
      <dl class={s('metadata')}>
        <div class={s('inspected')}>
          <dt>Inspected URL</dt>
          <dd>
            <code>{result.pageUrl}</code>
          </dd>
        </div>
        <div>
          <dt>Scanned at</dt>
          <dd>
            <time dateTime={result.scannedAt}>{formatScannedAt(result.scannedAt)}</time>
          </dd>
        </div>
        <div>
          <dt>Evidence</dt>
          <dd>{describeScan(result).configCapture}</dd>
        </div>
        <div>
          <dt>Extension version</dt>
          <dd>{metadata.extensionVersion}</dd>
        </div>
        <div>
          <dt>Browser</dt>
          <dd>{metadata.browser}</dd>
        </div>
      </dl>
    </>
  );
}

/**
Says what the report covers and what it cannot show, for a reader who was not at the scan.
*/
function AboutReport({
  result,
  raw,
}: {
  readonly result: ScanResult;
  readonly raw: boolean;
}): JSX.Element {
  const coverage = summarizeCoverage(result);
  return (
    <section class={s('card')} aria-label="About this report">
      <h2>About this report</h2>
      <dl class={s('about')}>
        <div>
          <dt>What was checked</dt>
          <dd>
            {coverage.run} checks ran against what the browser showed for this page at the scan
            time: {coverage.passed} passed, {coverage.findings} are findings, {coverage.unverified}{' '}
            could not be verified, {coverage.notApplicable} did not apply, and{' '}
            {coverage.observations} are observations without a verdict.
          </dd>
        </div>
        <div>
          <dt>What a scan cannot show</dt>
          <dd>
            A scan is a snapshot of browser-visible signals. It cannot see server-side API calls,
            webhooks, or account settings, and it does not show that a payment succeeds. A check
            that could not be verified is not a pass; findings to verify manually need a person to
            confirm them.
          </dd>
        </div>
        <div>
          <dt>Who produced it</dt>
          <dd>
            {INDEPENDENCE_NOTE}{' '}
            {raw
              ? 'This report includes the raw evidence; review it before sharing.'
              : 'URL query values, the client key, and callback source are redacted in this report.'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function FixFirst({ issues }: { readonly issues: readonly IssueRow[] }): JSX.Element {
  const priorities = issues
    .filter(({ status }) => status === 'fail' || status === 'warn')
    .slice(0, FIX_FIRST_LIMIT);
  const more = issues.length - priorities.length;
  return (
    <section class={s('card')}>
      <h2>Fix first</h2>
      {priorities.length === 0 ? (
        <p class="muted">No fails or warnings to fix.</p>
      ) : (
        <ol class={s('priorities')}>
          {priorities.map(({ id, title, detail, remediation, owner }) => (
            <li key={id}>
              <strong>{title}</strong>
              {detail !== null && <p>{detail}</p>}
              <p>
                <b>Fix:</b> {remediation}
              </p>
              <p class="muted">Owner: {owner}</p>
            </li>
          ))}
        </ol>
      )}
      {more > 0 && (
        <p class={s('more')}>
          <a href="#findings">
            {more} more {more === 1 ? 'finding' : 'findings'} below
          </a>
        </p>
      )}
    </section>
  );
}

/**
Shows the exact text the toolbar copies, on screen only, so the reader can
review it before pasting it into a coding agent.
*/
function FixPrompt({ prompt }: { readonly prompt: string }): JSX.Element {
  return (
    <details class={s('screenOnly')}>
      <summary class={s('promptSummary')}>Fix prompt for a coding agent</summary>
      <CodeSection
        title="Fix prompt"
        text={prompt}
        note="Paste this into a coding agent that has the source code of this checkout. It is always redacted, whatever the raw evidence setting."
      />
    </details>
  );
}

function FindingSection({
  title,
  groups,
  unverified,
  kind,
  filter,
}: {
  readonly title: string;
  readonly groups: readonly IssueGroup[];
  readonly unverified: number;
  readonly kind: string;
  readonly filter: Filter;
}): JSX.Element {
  const issues = groups.flatMap((group) => group.issues);
  const hasMatch = filter === 'all' || issues.some((issue) => issue.status === filter);
  return (
    <section class={s('findingSection')}>
      <h3>{title}</h3>
      {issues.length === 0 && <p class="muted">{`No ${kind} findings in the checks that ran.`}</p>}
      {unverified > 0 && (
        <p class="muted">
          {`${unverified} ${kind} ${unverified === 1 ? 'check' : 'checks'} could not be verified; see Could not verify.`}
        </p>
      )}
      {issues.length > 0 && (
        <>
          {!hasMatch && <p class={`muted ${s('screenOnly')}`}>No findings match this filter.</p>}
          <div class={hasMatch ? '' : s('noMatch')}>
            <FindingGrid issues={issues} label={title} />
          </div>
        </>
      )}
    </section>
  );
}

function countByStatus(
  issues: readonly IssueRow[]
): ((typeof ISSUE_STATUSES)[number] & { readonly count: number })[] {
  return ISSUE_STATUSES.map(({ status, label }) => ({
    status,
    label,
    count: issues.filter((issue) => issue.status === status).length,
  }));
}

function Findings({
  projection,
  totals,
}: {
  readonly projection: ReturnType<typeof buildFindingProjection>;
  readonly totals: ReturnType<typeof countByStatus>;
}): JSX.Element {
  const [filter, setFilter] = useState<Filter>('all');
  const all = totals.reduce((sum, { count }) => sum + count, 0);
  const filters = [{ status: 'all', label: 'All', count: all } as const, ...totals];

  return (
    <section class={s('card')} id="findings" aria-label="Findings" data-filter={filter}>
      <h2>Findings</h2>
      <div class={s('filters')} role="group" aria-label="Filter findings">
        {filters.map(({ status, label, count }) => (
          <button
            class="btn"
            key={status}
            aria-pressed={filter === status}
            onClick={() => {
              setFilter(status);
            }}
          >
            {label} <span class="dataBadge">{count}</span>
          </button>
        ))}
      </div>
      <FindingSection
        title="Best practices"
        groups={projection.bestPractices.issueGroups}
        unverified={projection.bestPractices.unverified}
        kind="best-practice"
        filter={filter}
      />
      <FindingSection
        title="Security"
        groups={projection.security.issueGroups}
        unverified={projection.security.unverified}
        kind="security"
        filter={filter}
      />
    </section>
  );
}

/**
The complete report for one scan, with export actions outside the printed
content. The report shows the result redacted for sharing unless the reader
chooses to include the raw evidence.
*/
export function Report({
  result: scanned,
  metadata,
  initialRaw = false,
  onExportJson,
  onExportPdf,
  onCopyFixPrompt,
}: Properties): JSX.Element {
  useTheme();
  const [raw, setRaw] = useState(initialRaw);
  const fixPrompt = useMemo(() => buildFixPrompt(scanned), [scanned]);
  if (scanned.sdkSupport.status === 'unsupported') {
    return (
      <main>
        <VersionOutdated version={scanned.sdkSupport.version} />
      </main>
    );
  }
  const result = raw ? scanned : redactScanResult(scanned);
  const projection = buildFindingProjection(result);
  const issues = listIssues(result.checks);
  const totals = countByStatus(issues);
  const unverified = projection.skippedChecks.filter((check) => check.unverified);
  const notApplicable = projection.skippedChecks.filter((check) => !check.unverified);
  const successes = [
    { title: 'Best practices', checks: projection.bestPractices.successfulChecks },
    { title: 'Security', checks: projection.security.successfulChecks },
  ];

  return (
    <div class={s('page')}>
      <header class={s('toolbar')}>
        <InspectorBrand />
        <div>
          <label class={s('rawToggle')}>
            <input
              type="checkbox"
              checked={raw}
              onChange={(event) => {
                setRaw(event.currentTarget.checked);
              }}
            />
            <span>Include raw evidence</span>
          </label>
          <FixPromptButton result={scanned} onCopy={onCopyFixPrompt} />
          <button
            class="btn"
            onClick={() => {
              onExportJson(raw);
            }}
          >
            <InspectorIcon name="download" /> Export JSON
          </button>
          <button class="btn btnPrimary" onClick={onExportPdf}>
            <InspectorIcon name="download" /> Export PDF
          </button>
        </div>
        <p class={s('exportNote')}>
          Exports redact URL query values, the client key, and callback source unless raw evidence
          is included. The fix prompt is always redacted.
        </p>
      </header>
      <main class={s('report')}>
        <ReportMetadataBlock result={result} metadata={metadata} />
        <div class={s('summary')}>
          <HealthScore result={result} />
          <StandardComplianceBadge result={result} />
        </div>
        <ul class={s('totals')} aria-label="Finding counts">
          {totals.map(({ status, label, count }) => (
            <li key={status}>
              <StatusTag tone={status}>{label}</StatusTag>
              <strong>{count}</strong>
            </li>
          ))}
        </ul>
        <FixFirst issues={issues} />
        {fixPrompt !== null && <FixPrompt prompt={fixPrompt} />}
        <AboutReport result={result} raw={raw} />
        <IdentityCard result={result} />
        <Findings projection={projection} totals={totals} />
        <section class={s('card')}>
          <h2>
            Could not verify <span class="dataBadge">{unverified.length}</span>
          </h2>
          <p class="muted">
            The scan lacked the evidence to decide these checks, so they may still apply. Follow
            each reason, then scan again.
          </p>
          <SkippedGrid
            checks={unverified}
            label="Checks that could not be verified"
            empty="Every applicable check could be verified."
          />
        </section>
        <section class={s('card')}>
          <h2>Successful checks</h2>
          <div class={s('successGrid')}>
            {successes.map(({ title, checks }) => (
              <section key={title}>
                <h3>{title}</h3>
                {checks.length === 0 ? (
                  <p class="muted">No successful checks recorded.</p>
                ) : (
                  <SuccessGrid checks={checks} label={title} />
                )}
              </section>
            ))}
          </div>
        </section>
        <section class={s('card')}>
          <h2>
            Observations <span class="dataBadge">{projection.observations.length}</span>
          </h2>
          <ObservationGrid observations={projection.observations} />
        </section>
        <section class={s('card')}>
          <h2>
            Not applicable <span class="dataBadge">{notApplicable.length}</span>
          </h2>
          <SkippedGrid
            checks={notApplicable}
            label="Checks that do not apply"
            empty="No checks were skipped as not applicable."
          />
        </section>
        <section class={s('card')}>
          <h2>
            Network <span class="dataBadge">{projection.network.capturedRequests.length}</span>
          </h2>
          <NetworkGrid requests={projection.network.capturedRequests} />
          <h3 class={s('subheading')}>Checkout document headers</h3>
          <DocumentHeadersGrid headers={projection.network.documentHeaders} />
        </section>
        <section class={s('config')}>
          <h2>Extracted config</h2>
          {buildRawConfigSections(projection.rawConfig).map(({ title, text, note }) => (
            <CodeSection
              key={title}
              title={title}
              text={text}
              {...(note !== undefined && { note })}
            />
          ))}
        </section>
        <footer class={s('footer')}>
          Generated by Adyen Web Inspector v{metadata.extensionVersion} ·{' '}
          {formatScannedAt(result.scannedAt)} · {INDEPENDENCE_NOTE}
        </footer>
      </main>
    </div>
  );
}
