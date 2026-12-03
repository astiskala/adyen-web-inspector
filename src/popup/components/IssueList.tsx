import type { JSX } from 'preact';
import {
  documentationLinkLabel,
  groupIssues,
  summarizeCoverage,
  type IssueRow,
} from '../../shared/export-report.js';
import type { CheckResult } from '../../shared/types.js';
import { CheckReference } from './CheckReference.js';
import { StatusTag } from './StatusTag.js';
import styles from './IssueList.module.css';
import { cssModule } from './css-module.js';

const s = cssModule(styles);

interface Properties {
  readonly checks: readonly CheckResult[];
  readonly compact?: boolean;
  readonly detailed?: boolean;
  /**
  Opens the finding where its evidence is shown; without it, titles are plain text.
  */
  readonly onOpenIssue?: (issue: IssueRow) => void;
}

type ItemProperties = Pick<Properties, 'onOpenIssue'> & {
  readonly issue: IssueRow;
  readonly detailed: boolean;
};

function IssueItem({ issue, detailed, onOpenIssue }: ItemProperties): JSX.Element {
  const open =
    onOpenIssue === undefined
      ? undefined
      : (): void => {
          onOpenIssue(issue);
        };
  if (!detailed) {
    return (
      <li class={s('item')}>
        {open === undefined ? (
          issue.title
        ) : (
          <button class={s('open')} onClick={open}>
            {issue.title}
          </button>
        )}
      </li>
    );
  }

  return (
    <li class={s('item')}>
      <details>
        <summary class={s('summary')}>{issue.title}</summary>
        <div class={s('detail')}>
          <p class={s('impact')}>{issue.impact}</p>
          {issue.observed !== null && (
            <p>
              <strong>Observed:</strong> {issue.observed}
            </p>
          )}
          {issue.detail !== null && <p>{issue.detail}</p>}
          <p>
            <strong>Fix:</strong> {issue.remediation}
          </p>
          <a href={issue.docsUrl} target="_blank" rel="noopener noreferrer">
            {documentationLinkLabel(issue.docsUrl)}
          </a>
          <CheckReference id={issue.id} />
          {open !== undefined && (
            <button class={s('open')} onClick={open}>
              Open in the full report
            </button>
          )}
        </div>
      </details>
    </li>
  );
}

/**
Says that nothing failed or warned among the checks that could run, and how
many could not, so an empty list is not read as a clean bill of health.
*/
function NoFailsOrWarnings({
  checks,
  compact,
}: Pick<Properties, 'checks'> & { readonly compact: boolean }): JSX.Element {
  const { run, unverified, notApplicable } = summarizeCoverage({ checks });
  return (
    <p class={s('empty')}>
      <StatusTag tone={unverified === 0 ? 'pass' : 'neutral'} plain>
        No fails or warnings
      </StatusTag>
      {!compact && (
        <>
          {` in the ${run - unverified - notApplicable} checks that ran.`}
          {unverified > 0 && ` ${unverified} could not be verified.`}
        </>
      )}
    </p>
  );
}

/**
Presents the findings by status, with expandable fixes and documentation in Detailed.
*/
export function IssueList({
  checks,
  compact = false,
  detailed = true,
  onOpenIssue,
}: Properties): JSX.Element {
  const groups = groupIssues(checks);
  const hasFailuresOrWarnings = groups.some(({ status }) => status === 'fail' || status === 'warn');
  const expandedGroup =
    !compact || detailed || hasFailuresOrWarnings ? groups[0]?.status : undefined;

  return (
    <section class={s('checks')} data-compact={compact} aria-label="Findings">
      <h2>Findings</h2>
      {!hasFailuresOrWarnings && <NoFailsOrWarnings checks={checks} compact={compact} />}
      {groups.map(({ status, label, issues }) => (
        <details key={status} class={s('section')} open={status === expandedGroup}>
          <summary class={s('sectionHeader')}>
            <StatusTag tone={status} plain>
              {label}
            </StatusTag>
            <span class={s('count')}>{issues.length}</span>
          </summary>
          <ul class={s('list')}>
            {issues.map((issue) => (
              <IssueItem
                key={issue.id}
                issue={issue}
                detailed={detailed}
                {...(onOpenIssue !== undefined && { onOpenIssue })}
              />
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
