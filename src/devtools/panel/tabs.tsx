import type { JSX } from 'preact';
import type { ScanResult, CheckResult } from '../../shared/types.js';
import {
  buildFindingProjection,
  buildRawConfigSections,
  type compareScans,
  type IssueGroup,
} from '../../shared/export-report.js';
import { formatScannedAt } from '../../shared/export-metadata.js';
import { CheckReference } from '../../popup/components/CheckReference.js';
import { IdentityCard } from '../../popup/components/IdentityCard.js';
import { HealthScore } from '../../popup/components/HealthScore.js';
import { IssueList } from '../../popup/components/IssueList.js';
import { StandardComplianceBadge } from '../../popup/components/StandardComplianceBadge.js';
import { StatusTag } from '../../popup/components/StatusTag.js';
import { CodeSection } from '../../popup/components/CodeSection.js';
import {
  DocumentHeadersGrid,
  FindingGrid,
  NetworkGrid,
  ObservationGrid,
  SkippedGrid,
  SuccessGrid,
} from '../../popup/components/ScanTables.js';
import styles from './panel.module.css';
import { cssModule } from '../../popup/components/css-module.js';

const s = cssModule(styles);

interface Properties {
  readonly result: ScanResult;
}

/**
The tabs that show the evidence findings rest on.
*/
export type EvidenceTab = 'Extracted config' | 'Network';

interface FindingTabProperties extends Properties {
  readonly onViewEvidence: (tab: EvidenceTab) => void;
}

interface CategorizedCheckTabProperties {
  readonly issueGroups: readonly IssueGroup[];
  readonly successfulChecks: readonly CheckResult[];
  readonly unverified: number;
  /**
  How the tab's checks are named in its empty states, such as `security`.
  */
  readonly kind: string;
  readonly evidence: { readonly tab: EvidenceTab; readonly label: string };
  readonly onViewEvidence: (tab: EvidenceTab) => void;
}

function CategorizedCheckTab({
  issueGroups,
  successfulChecks,
  unverified,
  kind,
  evidence,
  onViewEvidence,
}: CategorizedCheckTabProperties): JSX.Element {
  function evidenceLink(): JSX.Element {
    return (
      <button
        class="linkButton"
        onClick={() => {
          onViewEvidence(evidence.tab);
        }}
      >
        {evidence.label}
      </button>
    );
  }

  return (
    <div class={s('tabContent')}>
      <section class={s('card')}>
        <h2>Findings</h2>
        {issueGroups.length === 0 && (
          <p class="muted">{`No ${kind} findings in the checks that ran.`}</p>
        )}
        {unverified > 0 && (
          <p class={s('unverified')}>
            <StatusTag tone="neutral" plain>
              {`${unverified} ${kind} ${unverified === 1 ? 'check' : 'checks'} could not be verified.`}
            </StatusTag>{' '}
            See Skipped checks for what each one needs.
          </p>
        )}
        {issueGroups.map((group, index) => (
          // Only the most severe group starts open, so a long tab stays scannable in a narrow panel.
          <details class={s('statusGroup')} key={group.status} open={index === 0}>
            <summary>
              <h3>
                {group.label} <span class="dataBadge">{group.issues.length}</span>
              </h3>
            </summary>
            <FindingGrid issues={group.issues} label={group.label} evidenceLink={evidenceLink} />
          </details>
        ))}
      </section>
      <section class={s('card')}>
        <h2>Successful checks</h2>
        {successfulChecks.length === 0 ? (
          <p class="muted">{`No successful ${kind} checks recorded.`}</p>
        ) : (
          <SuccessGrid checks={successfulChecks} label="Successful checks" />
        )}
      </section>
    </div>
  );
}

type ScanComparison = NonNullable<ReturnType<typeof compareScans>>;

const CHANGES = [
  { key: 'resolved', label: 'Resolved', tone: 'pass' },
  { key: 'unconfirmed', label: 'No longer reported, not confirmed fixed', tone: 'neutral' },
  { key: 'added', label: 'New', tone: 'warn' },
] as const;

/**
Shows what changed since the previous scan of the same page, so a fix can be
confirmed. A finding is resolved only when its check now passes.
*/
function ScanChanges({ comparison }: { readonly comparison: ScanComparison }): JSX.Element {
  const changes = CHANGES.flatMap(({ key, label, tone }) =>
    comparison[key].map((finding) => ({ ...finding, label, tone }))
  );
  return (
    <section class={s('card')} aria-label="Changes since the previous scan">
      <h2>Since the previous scan</h2>
      <p class="muted">
        Compared with the scan of this page at{' '}
        <time dateTime={comparison.previousScannedAt}>
          {formatScannedAt(comparison.previousScannedAt)}
        </time>
        .
      </p>
      {changes.length === 0 ? (
        <p>No findings changed.</p>
      ) : (
        <ul class={s('changes')}>
          {changes.map(({ id, title, label, tone }) => (
            <li key={`${label}-${id}`}>
              <StatusTag tone={tone} plain>
                {label}
              </StatusTag>
              <span>{title}</span>
              <CheckReference id={id} />
            </li>
          ))}
        </ul>
      )}
      <p class="muted">
        {comparison.stillOpen} {comparison.stillOpen === 1 ? 'finding is' : 'findings are'} still
        open.
      </p>
    </section>
  );
}

/**
Combined overview of health, implementation identity, findings, observations,
and what changed since the previous scan.
*/
export function OverviewTab({
  result,
  comparison,
}: Properties & { readonly comparison: ScanComparison | null }): JSX.Element {
  return (
    <div class={`${s('tabContent')} ${s('overview')}`}>
      <div class={s('stack')}>
        <HealthScore result={result} />
        <StandardComplianceBadge result={result} />
        {comparison !== null && <ScanChanges comparison={comparison} />}
      </div>
      <div class={s('stack')}>
        <IdentityCard result={result} />
        <div class={s('card')}>
          <IssueList key={result.scannedAt} checks={result.checks} />
        </div>
        <section class={s('card')}>
          <h2>Observations</h2>
          <ObservationGrid observations={buildFindingProjection(result).observations} />
        </section>
      </div>
    </div>
  );
}

/**
Best-practice findings grouped by status plus successful best-practice checks.
*/
export function BestPracticesTab({ result, onViewEvidence }: FindingTabProperties): JSX.Element {
  return (
    <CategorizedCheckTab
      {...buildFindingProjection(result).bestPractices}
      kind="best-practice"
      evidence={{ tab: 'Extracted config', label: 'View extracted config' }}
      onViewEvidence={onViewEvidence}
    />
  );
}

/**
Security and third-party findings grouped by status plus successful checks.
*/
export function SecurityTab({ result, onViewEvidence }: FindingTabProperties): JSX.Element {
  return (
    <CategorizedCheckTab
      {...buildFindingProjection(result).security}
      kind="security"
      evidence={{ tab: 'Network', label: 'View requests and headers' }}
      onViewEvidence={onViewEvidence}
    />
  );
}

/**
Network evidence: the requests recorded during the scan and the checkout document's headers.
*/
export function NetworkTab({ result }: Properties): JSX.Element {
  const { capturedRequests, documentHeaders } = buildFindingProjection(result).network;

  return (
    <div class={s('tabContent')}>
      <section class={s('card')}>
        <h2>
          Captured requests <span class="dataBadge">{capturedRequests.length}</span>
        </h2>
        <NetworkGrid requests={capturedRequests} />
      </section>
      <section class={s('card')}>
        <h2>Checkout document headers</h2>
        <DocumentHeadersGrid headers={documentHeaders} />
      </section>
    </div>
  );
}

/**
JSON view of selected captured or inferred checkout fields and SDK metadata.
*/
export function RawConfigTab({ result }: Properties): JSX.Element {
  const sections = buildRawConfigSections(buildFindingProjection(result).rawConfig);

  return (
    <div class={s('tabContent')}>
      <h2 class="visuallyHidden">Extracted config</h2>
      {sections.map(({ title, text, note }) => (
        <CodeSection key={title} title={title} text={text} {...(note !== undefined && { note })} />
      ))}
    </div>
  );
}

/**
Lists skipped checks with their reasons: first the ones the scan could not
verify, which may still apply, then the ones that do not apply.
*/
export function SkippedChecksTab({ result }: Properties): JSX.Element {
  const skipped = buildFindingProjection(result).skippedChecks;
  const unverified = skipped.filter((check) => check.unverified);
  const notApplicable = skipped.filter((check) => !check.unverified);

  return (
    <div class={s('tabContent')}>
      <section class={s('card')}>
        <h2>
          Could not verify <span class="dataBadge">{unverified.length}</span>
        </h2>
        <p class="muted">
          The scan lacked the evidence to decide these checks, so they may still apply. Follow each
          reason, then scan again.
        </p>
        <SkippedGrid
          checks={unverified}
          label="Checks that could not be verified"
          empty="Every applicable check could be verified."
        />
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
    </div>
  );
}
