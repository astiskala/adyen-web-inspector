import type { ComponentChildren, JSX } from 'preact';
import {
  type buildFindingProjection,
  documentationLinkLabel,
  ISSUE_LABELS,
  type IssueRow,
} from '../../shared/export-report.js';
import type { CheckResult } from '../../shared/types.js';
import { CheckReference } from './CheckReference.js';
import { StatusTag } from './StatusTag.js';

type Projection = ReturnType<typeof buildFindingProjection>;

/**
A list of finding rows; no view needs to reformat remediation or links. The
rows sit in three columns that stack in narrow views, such as a docked
DevTools panel, and each carries its check ID as an anchor, so a view can
open at one finding.
*/
export function FindingGrid({
  issues,
  label,
  evidenceLink,
}: {
  readonly issues: readonly IssueRow[];
  readonly label: string;
  /**
  A view's link from a finding to where it shows the evidence, such as another tab.
  */
  readonly evidenceLink?: (issue: IssueRow) => ComponentChildren;
}): JSX.Element {
  return (
    <ul class="findingList" aria-label={label}>
      {issues.map((issue) => (
        <li key={issue.id} id={`finding-${issue.id}`} tabIndex={-1} data-status={issue.status}>
          <div>
            <StatusTag tone={issue.status}>{ISSUE_LABELS[issue.status]}</StatusTag>
            <small>{issue.impact}</small>
          </div>
          <div>
            <strong>{issue.title}</strong>
            {issue.observed !== null && (
              <small>
                <b>Observed:</b> {issue.observed}
              </small>
            )}
            {issue.detail !== null && <small>{issue.detail}</small>}
            <CheckReference id={issue.id} />
            {evidenceLink !== undefined && <small>{evidenceLink(issue)}</small>}
          </div>
          <div>
            <small>
              <b>How to fix</b>
            </small>
            {issue.remediation}
            <small>
              <a href={issue.docsUrl} target="_blank" rel="noopener noreferrer">
                {documentationLinkLabel(issue.docsUrl)}
              </a>
            </small>
            <small>Owner: {issue.owner}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
A data grid of successful checks for the panel and report, each with the
detail that says what its pass does and does not show.
*/
export function SuccessGrid({
  checks,
  label,
}: {
  readonly checks: readonly CheckResult[];
  readonly label: string;
}): JSX.Element {
  return (
    <table class="dataGrid" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Status</th>
          <th scope="col">Check</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((check) => (
          <tr key={check.id}>
            <td>
              <StatusTag tone="pass">Pass</StatusTag>
            </td>
            <td>
              <span>{check.title}</span>
              {check.detail !== undefined && <small>{check.detail}</small>}
              <CheckReference id={check.id} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
Renders what the scan observed without a verdict: the informational results.
*/
export function ObservationGrid({
  observations,
}: {
  readonly observations: Projection['observations'];
}): JSX.Element {
  if (observations.length === 0) return <p class="muted">No observations recorded.</p>;
  return (
    <table class="dataGrid" aria-label="Observations">
      <thead>
        <tr>
          <th scope="col">Observation</th>
          <th scope="col">Basis</th>
        </tr>
      </thead>
      <tbody>
        {observations.map((observation) => (
          <tr key={observation.id}>
            <td>
              <span>{observation.title}</span>
              <CheckReference id={observation.id} />
            </td>
            <td class="muted">{observation.detail ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
Renders skipped checks of one kind and the reason each check recorded.
*/
export function SkippedGrid({
  checks,
  label,
  empty,
}: {
  readonly checks: Projection['skippedChecks'];
  readonly label: string;
  readonly empty: string;
}): JSX.Element {
  if (checks.length === 0) return <p class="muted">{empty}</p>;
  return (
    <table class="dataGrid" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Check</th>
          <th scope="col">Reason</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((check) => (
          <tr key={check.id}>
            <td>
              <span>{check.title}</span>
              <CheckReference id={check.id} />
            </td>
            <td class="muted">{check.reason ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
Renders captured requests without turning page-controlled values into links.
*/
export function NetworkGrid({
  requests,
}: {
  readonly requests: Projection['network']['capturedRequests'];
}): JSX.Element {
  if (requests.length === 0) return <p class="muted">No Adyen requests captured.</p>;
  return (
    <>
      <table class="dataGrid networkGrid" aria-label="Captured requests">
        <thead>
          <tr>
            <th scope="col">Type</th>
            <th scope="col">URL</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => (
            <tr key={`${request.type}-${request.url}-${request.statusCode}`}>
              <td>{request.type}</td>
              <td>
                <code>{request.url}</code>
              </td>
              <td>
                <HttpStatus code={request.statusCode} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted gridLegend">— means the scan did not observe an HTTP status.</p>
    </>
  );
}

function HttpStatus({ code }: { readonly code: number }): JSX.Element {
  if (code >= 200 && code < 300) {
    return (
      <span class="dataBadge" data-tone="pass">
        {code}
      </span>
    );
  }
  return <span>{code === 0 ? '—' : code}</span>;
}

const HEADER_SOURCES = {
  captured: "From the tab's own response during the scan.",
  fetched:
    'From a separate request the scan made for the document, which can differ from what the tab received.',
} as const;

/**
Renders the checkout document's response headers, which the header and CSP
checks read, or says that the scan could not read them.
*/
export function DocumentHeadersGrid({
  headers,
}: {
  readonly headers: Projection['network']['documentHeaders'];
}): JSX.Element {
  if (headers.status === 'unavailable') {
    return (
      <p class="muted">
        The scan could not read the checkout document&apos;s response headers, so the checks that
        read them could not be verified.
      </p>
    );
  }
  return (
    <>
      <p class="muted gridLegend">
        <code>{headers.url}</code> · {HEADER_SOURCES[headers.source]}
      </p>
      <table class="dataGrid headersGrid" aria-label="Checkout document headers">
        <thead>
          <tr>
            <th scope="col">Header</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {headers.headers.map(({ name, value }) => (
            <tr key={`${name}:${value}`}>
              <td>{name}</td>
              <td>
                <code>{value}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
