/**
Finding projection — how every view presents a scan result: issue rows
grouped by impact with remediation and documentation resolved, successful
and skipped checks, captured network, raw configuration, and implementation
attributes. The popup, DevTools panel, PDF, and JSON reports render these
rows in projection order; none of them sorts or rewords issues itself.
*/

import { readAdyenEndpoint } from './adyen-endpoint.js';
import { INTEGRATION_FLOW_LABELS } from './constants.js';
import {
  getImpactLevel,
  IMPACT_LABELS,
  isIssue,
  ISSUE_IMPACT_ORDER,
  ISSUE_SEVERITIES,
  type IssueCheck,
} from './results.js';
import type {
  AdyenEnvironment,
  AdyenRegion,
  CapturedRequest,
  CheckCategory,
  CheckId,
  CheckImpact,
  CheckoutConfig,
  CheckResult,
  ImplementationAttributes,
  IntegrationFlavor,
  IntegrationFlow,
  ScanResult,
  StandardCompliance,
} from './types.js';

const ADYEN_WEB_BEST_PRACTICES_DOC = 'https://docs.adyen.com/online-payments/web-best-practices/';

const BEST_PRACTICE_CATEGORIES: ReadonlySet<CheckCategory> = new Set([
  'sdk-identity',
  'version-lifecycle',
  'environment',
  'auth',
  'callbacks',
  'risk',
]);
const SECURITY_CATEGORIES: ReadonlySet<CheckCategory> = new Set(['security', 'third-party']);

/**
Display values of the implementation attributes, shared by the popup, panel, and reports.
*/
interface ImplementationSummary {
  readonly sdkVersion: string;
  readonly environment: AdyenEnvironment | 'unknown';
  /**
  Null for test, which uses a global endpoint rather than a live region.
  */
  readonly region: AdyenRegion | null;
  readonly flow: IntegrationFlow;
  readonly flavor: IntegrationFlavor;
  readonly importMethod: ImplementationAttributes['importMethod'];
}

/**
One issue as every view renders it.
*/
export interface IssueRow {
  readonly id: CheckId;
  readonly category: CheckCategory;
  readonly severity: IssueCheck['severity'];
  readonly title: string;
  /**
  Label of the issue's impact group.
  */
  readonly impact: string;
  readonly impactLevel: CheckImpact;
  readonly detail: string | null;
  /**
  Reader-friendly remediation; a severity-based default when the check has none.
  */
  readonly remediation: string;
  /**
  The check's documentation, else the Adyen Web best practices.
  */
  readonly docsUrl: string;
}

/**
Link text for an issue's documentation, naming Adyen when the link opens the Adyen documentation.
*/
export function documentationLinkLabel(documentationUrl: string): string {
  return documentationUrl.startsWith('https://docs.adyen.com/')
    ? 'Read Adyen documentation'
    : 'Read documentation';
}

/**
Status labels in the same order as the finding projection.
*/
export const ISSUE_LABELS = { fail: 'Fail', warn: 'Warning', notice: 'Notice' } as const;

export const ISSUE_STATUSES = ISSUE_SEVERITIES.map((severity) => ({
  severity,
  label: ISSUE_LABELS[severity],
}));

/**
Issues of one impact, sorted by severity then title.
*/
export interface IssueGroup {
  readonly impact: CheckImpact;
  readonly label: string;
  readonly issues: readonly IssueRow[];
}

interface ExportCategorySection {
  readonly issues: readonly IssueRow[];
  readonly successfulChecks: readonly CheckResult[];
}

interface ExportSkippedCheck {
  readonly id: CheckId;
  readonly category: CheckCategory;
  readonly title: string;
  readonly detail: string | null;
  /**
  Why the check was skipped: its detail, which every skip states.
  */
  readonly reason: string | null;
}

interface ExportNetworkData {
  readonly capturedRequests: readonly CapturedRequest[];
}

interface ExportRawConfigData {
  /**
  Options captured from AdyenCheckout and component calls.
  */
  readonly checkoutConfig: CheckoutConfig | null;
  /**
  True when AdyenCheckout's options were captured whole.
  */
  readonly checkoutConfigComplete: boolean;
  readonly componentConfig: CheckoutConfig | null;
  readonly inferredCheckoutConfig: CheckoutConfig | null;
  readonly pageJsonCheckoutConfig: CheckoutConfig | null;
  readonly sdkMetadata: ScanResult['payload']['page']['adyenMetadata'];
}

export interface ReportExportData {
  readonly implementationAttributes: ImplementationSummary;
  readonly standardCompliance: StandardCompliance;
  readonly issues: readonly IssueRow[];
  readonly bestPractices: ExportCategorySection;
  readonly security: ExportCategorySection;
  readonly skippedChecks: readonly ExportSkippedCheck[];
  readonly network: ExportNetworkData;
  readonly rawConfig: ExportRawConfigData;
}

interface FindingSection {
  readonly issueGroups: readonly IssueGroup[];
  readonly successfulChecks: readonly CheckResult[];
}

interface FindingProjection {
  readonly bestPractices: FindingSection;
  readonly security: FindingSection;
  readonly skippedChecks: readonly ExportSkippedCheck[];
  readonly network: ExportNetworkData;
  readonly rawConfig: ExportRawConfigData;
}

function bySeverityThenTitle(a: IssueCheck, b: IssueCheck): number {
  return (
    ISSUE_SEVERITIES.indexOf(a.severity) - ISSUE_SEVERITIES.indexOf(b.severity) ||
    a.title.localeCompare(b.title)
  );
}

function frameRemediationExample(text: string): string {
  if (text.startsWith('AdyenCheckout(')) {
    return `Update your AdyenCheckout configuration. Example: ${text}`;
  }
  if (text.startsWith('Content-Security-Policy:')) {
    return `Update your Content-Security-Policy header on the checkout response. Example: ${text}`;
  }
  if (/^[A-Z-]+:\s+/i.test(text)) {
    return `Set this response header on the checkout page: ${text}`;
  }
  return text.startsWith('<script') || text.startsWith('<link') || text.startsWith('<iframe')
    ? `Update your markup to match this secure example: ${text}`
    : text;
}

function resolveRemediation(check: CheckResult, impact: CheckImpact): string {
  if (check.remediation !== undefined) return frameRemediationExample(check.remediation);
  if (check.severity !== 'notice') {
    return 'Follow the linked Adyen guidance, apply the configuration change, then rerun the scan.';
  }
  return impact === 'low'
    ? 'Review this recommended improvement, apply the change, then rerun the scan.'
    : 'Review this item manually in your site config and network headers before going live.';
}

function toIssueRow(check: IssueCheck, impact: CheckImpact): IssueRow {
  return {
    id: check.id,
    category: check.category,
    severity: check.severity,
    title: check.title,
    impact: IMPACT_LABELS[impact],
    impactLevel: impact,
    detail: check.detail ?? null,
    remediation: resolveRemediation(check, impact),
    docsUrl: check.docsUrl ?? ADYEN_WEB_BEST_PRACTICES_DOC,
  };
}

/**
Groups issues by impact in priority order, sorted by severity then title
within each group. Empty groups are omitted and non-issues are ignored.
*/
export function groupIssuesByImpact(checks: readonly CheckResult[]): IssueGroup[] {
  const issues = checks.filter(isIssue);
  return ISSUE_IMPACT_ORDER.map((impact) => ({
    impact,
    label: IMPACT_LABELS[impact],
    issues: issues
      .filter((check) => getImpactLevel(check) === impact)
      .toSorted(bySeverityThenTitle)
      .map((check) => toIssueRow(check, impact)),
  })).filter((group) => group.issues.length > 0);
}

function flattenGroups(groups: readonly IssueGroup[]): IssueRow[] {
  return groups.flatMap((group) => group.issues);
}

function buildFindingSection(
  checks: readonly CheckResult[],
  categories: ReadonlySet<CheckCategory>
): FindingSection {
  const matching = checks.filter((check) => categories.has(check.category));
  return {
    issueGroups: groupIssuesByImpact(matching),
    successfulChecks: matching
      .filter((check) => check.severity === 'pass')
      .toSorted((a, b) => a.title.localeCompare(b.title)),
  };
}

function buildExportSection(section: FindingSection): ExportCategorySection {
  return {
    issues: flattenGroups(section.issueGroups),
    successfulChecks: section.successfulChecks,
  };
}

function buildSkippedChecks(result: ScanResult): ExportSkippedCheck[] {
  return result.checks
    .filter((check) => check.severity === 'skip')
    .map((check) => ({
      id: check.id,
      category: check.category,
      title: check.title,
      detail: check.detail ?? null,
      reason: check.detail ?? null,
    }));
}

function buildNetworkData(result: ScanResult): ExportNetworkData {
  const capturedRequests = result.payload.capturedRequests.filter(
    (request) => request.type !== 'other' || readAdyenEndpoint(request.url) !== null
  );

  return { capturedRequests };
}

interface RawConfigSection {
  readonly title: string;
  readonly text: string;
}

function formatConfig(config: object | null, emptyMessage: string): string {
  return config === null ? emptyMessage : JSON.stringify(config, null, 2);
}

/**
Titles and pretty-printed contents of each extracted config source, shared by every view.
*/
export function buildRawConfigSections(rawConfig: ExportRawConfigData): RawConfigSection[] {
  return [
    {
      title: 'Captured Checkout Fields',
      text: formatConfig(rawConfig.checkoutConfig, 'No config captured.'),
    },
    {
      title: 'Mounted Component Fields',
      text: formatConfig(rawConfig.componentConfig, 'No component config captured.'),
    },
    {
      title: 'Inferred Checkout Fields',
      text: formatConfig(rawConfig.inferredCheckoutConfig, 'No inferred config captured.'),
    },
    {
      title: 'Page JSON Fields',
      text: formatConfig(rawConfig.pageJsonCheckoutConfig, 'No option-shaped page JSON captured.'),
    },
    { title: 'SDK Metadata', text: JSON.stringify(rawConfig.sdkMetadata, null, 2) },
  ];
}

function buildRawConfigData(result: ScanResult): ExportRawConfigData {
  const { observedConfig, adyenMetadata } = result.payload.page;
  const { captured, component, inferred } = observedConfig;
  return {
    checkoutConfig: captured?.options ?? null,
    checkoutConfigComplete: captured?.complete ?? false,
    componentConfig: component,
    inferredCheckoutConfig: inferred['adyen-request'] ?? null,
    pageJsonCheckoutConfig: inferred['page-json'] ?? null,
    sdkMetadata: adyenMetadata,
  };
}

/**
Reads the scan's implementation attributes as the values every view displays.
*/
export function summarizeImplementation(result: ScanResult): ImplementationSummary {
  const { attributes } = result;
  const environment = attributes.environment.value ?? 'unknown';
  return {
    sdkVersion: result.payload.versionInfo.detected ?? 'Unknown',
    environment,
    region: environment === 'test' ? null : attributes.region.value,
    flow: attributes.flow.value,
    flavor: attributes.flavor.value,
    importMethod: attributes.importMethod,
  };
}

/**
One implementation attribute as every view labels and shows it.
*/
interface ImplementationRow {
  readonly key: keyof ImplementationSummary;
  readonly label: string;
  readonly value: string;
}

/**
The implementation attributes in display order, labelled once for the
popup, panel, and PDF report. Region is left out for test.
*/
export function implementationRows(summary: ImplementationSummary): ImplementationRow[] {
  return [
    { key: 'sdkVersion', label: 'SDK Version', value: summary.sdkVersion },
    {
      key: 'environment',
      label: 'Environment',
      value: summary.environment === 'unknown' ? 'Unknown' : summary.environment,
    },
    ...(summary.region === null
      ? []
      : [{ key: 'region', label: 'Region', value: summary.region } as const]),
    { key: 'flow', label: 'Integration Flow', value: INTEGRATION_FLOW_LABELS[summary.flow] },
    { key: 'flavor', label: 'Integration Flavor', value: summary.flavor },
    { key: 'importMethod', label: 'Import Method', value: summary.importMethod },
  ];
}

/**
Projects a scan result into the sections shared by the DevTools panel and reports.
*/
export function buildFindingProjection(result: ScanResult): FindingProjection {
  return {
    bestPractices: buildFindingSection(result.checks, BEST_PRACTICE_CATEGORIES),
    security: buildFindingSection(result.checks, SECURITY_CATEGORIES),
    skippedChecks: buildSkippedChecks(result),
    network: buildNetworkData(result),
    rawConfig: buildRawConfigData(result),
  };
}

/**
Builds the JSON report data from the finding projection, with each issue
list flattened in impact, severity, then title order.
*/
export function buildReportExportData(result: ScanResult): ReportExportData {
  const projection = buildFindingProjection(result);

  return {
    implementationAttributes: summarizeImplementation(result),
    standardCompliance: result.standardCompliance,
    issues: flattenGroups(groupIssuesByImpact(result.checks)),
    bestPractices: buildExportSection(projection.bestPractices),
    security: buildExportSection(projection.security),
    skippedChecks: projection.skippedChecks,
    network: projection.network,
    rawConfig: projection.rawConfig,
  };
}
