/**
Finding projection — how every view presents a scan result: issue rows
grouped by impact with remediation and documentation resolved, successful
and skipped checks, captured network, raw configuration, and implementation
attributes, plus what the scan covered, how it compares with the previous
scan, and where it ran. The popup, DevTools panel, PDF, and JSON reports
render these rows in projection order; none of them sorts or rewords issues
itself.
*/

import { readAdyenEndpoint } from './adyen-endpoint.js';
import { INTEGRATION_FLOW_LABELS } from './constants.js';
import {
  getCertainty,
  getImpactLevel,
  IMPACT_LABELS,
  isIssue,
  ISSUE_IMPACT_ORDER,
  ISSUE_SEVERITIES,
  type IssueCheck,
} from './results.js';
import { hasCapturedCheckoutConfig, hasCompleteCheckoutConfig } from './scan-evidence.js';
import type {
  AdyenEnvironment,
  AdyenRegion,
  CapturedRequest,
  Certainty,
  CheckCategory,
  CheckId,
  CheckImpact,
  CheckoutConfig,
  CheckResult,
  DocumentHeaders,
  ImplementationAttributes,
  IntegrationFlavor,
  IntegrationFlow,
  ScanResult,
  StandardCompliance,
  WalletMethod,
} from './types.js';

/**
Adyen's Web best practices, the documentation of a finding whose check names none.
*/
export const ADYEN_WEB_BEST_PRACTICES_DOC =
  'https://docs.adyen.com/online-payments/web-best-practices/';

const BEST_PRACTICE_CATEGORIES: ReadonlySet<CheckCategory> = new Set([
  'sdk-identity',
  'version-lifecycle',
  'environment',
  'auth',
  'callbacks',
  'risk',
  'wallets',
]);
const SECURITY_CATEGORIES: ReadonlySet<CheckCategory> = new Set(['security', 'third-party']);
const WALLET_CATEGORIES: ReadonlySet<CheckCategory> = new Set(['wallets']);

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
What a finding asks of the reader: fix a failure, address a warning, verify
by hand what the scan cannot, or make a recommended improvement.
*/
export type FindingStatus = 'fail' | 'warn' | 'verify' | 'improve';

/**
Who usually acts on a finding of each category.
*/
const CATEGORY_OWNERS: Readonly<Record<CheckCategory, string>> = {
  'sdk-identity': 'Frontend developers',
  'version-lifecycle': 'Frontend developers',
  environment: 'Frontend developers',
  auth: 'Frontend developers, with an Adyen Customer Area admin for credentials',
  callbacks: 'Frontend developers',
  risk: 'Frontend developers',
  security: 'Web platform or infrastructure team',
  wallets:
    'Frontend developers, with an Adyen Customer Area admin for wallet registration and whoever hosts the site',
  'third-party': 'Owners of tags and marketing scripts',
};

/**
One issue as every view renders it.
*/
export interface IssueRow {
  readonly id: CheckId;
  readonly category: CheckCategory;
  readonly severity: IssueCheck['severity'];
  /**
  The group every view lists the issue under.
  */
  readonly status: FindingStatus;
  readonly title: string;
  /**
  Label of the issue's impact group.
  */
  readonly impact: string;
  readonly impactLevel: CheckImpact;
  /**
  Whether the evidence shows the finding or the scan inferred it.
  */
  readonly certainty: Certainty;
  readonly detail: string | null;
  /**
  The value the finding rests on, when the check reported one.
  */
  readonly observed: string | null;
  /**
  Reader-friendly remediation; a severity-based default when the check has none.
  */
  readonly remediation: string;
  /**
  Who usually acts on the finding, from its category.
  */
  readonly owner: string;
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
Status labels, shared by every view.
*/
export const ISSUE_LABELS: Readonly<Record<FindingStatus, string>> = {
  fail: 'Fail',
  warn: 'Warning',
  verify: 'Verify manually',
  improve: 'Improve',
};

/**
Statuses in the order every view lists them.
*/
export const ISSUE_STATUSES = (['fail', 'warn', 'verify', 'improve'] as const).map((status) => ({
  status,
  label: ISSUE_LABELS[status],
}));

/**
Issues of one status, sorted by impact, then severity, then title.
*/
export interface IssueGroup {
  readonly status: FindingStatus;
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
  /**
  True when the scan lacked the evidence to decide; false when the check does not apply.
  */
  readonly unverified: boolean;
}

/**
An informational result: what the scan observed, without a verdict.
*/
interface Observation {
  readonly id: CheckId;
  readonly category: CheckCategory;
  readonly title: string;
  readonly detail: string | null;
}

interface ExportNetworkData {
  readonly capturedRequests: readonly CapturedRequest[];
  /**
  The checkout document's response headers, or that the scan could not read them.
  */
  readonly documentHeaders: DocumentHeaders;
}

/**
How many checks a scan ran and what became of them; the counts add up to `run`.
*/
export interface ScanCoverage {
  readonly run: number;
  readonly passed: number;
  readonly findings: number;
  /**
  Skipped because the scan lacked the evidence to decide.
  */
  readonly unverified: number;
  /**
  Skipped because the check does not apply to this integration.
  */
  readonly notApplicable: number;
  readonly observations: number;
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
  readonly coverage: ScanCoverage;
  readonly issues: readonly IssueRow[];
  readonly bestPractices: ExportCategorySection;
  readonly security: ExportCategorySection;
  readonly observations: readonly Observation[];
  readonly skippedChecks: readonly ExportSkippedCheck[];
  readonly network: ExportNetworkData;
  readonly rawConfig: ExportRawConfigData;
}

interface FindingSection {
  readonly issueGroups: readonly IssueGroup[];
  readonly successfulChecks: readonly CheckResult[];
  /**
  Checks of the section the scan lacked the evidence to decide.
  */
  readonly unverified: number;
}

/**
What a scan observed of one wallet in one frame.
*/
interface WalletSummary {
  /**
  The wallet and where it runs, such as `Apple Pay in the checkout iframe on pay.example.com`.
  */
  readonly title: string;
  readonly facts: readonly { readonly label: string; readonly value: string }[];
}

interface FindingProjection {
  readonly bestPractices: FindingSection;
  readonly security: FindingSection;
  /**
  The wallet checks on their own, and what the scan observed of each wallet, for the Wallets tab.
  */
  readonly wallets: FindingSection & { readonly summaries: readonly WalletSummary[] };
  readonly observations: readonly Observation[];
  /**
  Skipped checks, the unverified ones first.
  */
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

function findingStatus(check: IssueCheck, impact: CheckImpact): FindingStatus {
  if (check.severity !== 'notice') return check.severity;
  return impact === 'manual' ? 'verify' : 'improve';
}

function toIssueRow(check: IssueCheck, impact: CheckImpact): IssueRow {
  return {
    id: check.id,
    category: check.category,
    severity: check.severity,
    status: findingStatus(check, impact),
    title: check.title,
    impact: IMPACT_LABELS[impact],
    impactLevel: impact,
    certainty: getCertainty(check),
    detail: check.detail ?? null,
    observed: check.observed ?? null,
    remediation: resolveRemediation(check, impact),
    docsUrl: check.docsUrl ?? ADYEN_WEB_BEST_PRACTICES_DOC,
    owner: CATEGORY_OWNERS[check.category],
  };
}

/**
Groups issues by status (fail, warning, verify manually, improve), each
sorted by impact, then severity, then title. Empty groups are omitted and
non-issues are ignored.
*/
export function groupIssues(checks: readonly CheckResult[]): IssueGroup[] {
  const issues = checks.filter(isIssue);
  const rows = ISSUE_IMPACT_ORDER.flatMap((impact) =>
    issues
      .filter((check) => getImpactLevel(check) === impact)
      .toSorted(bySeverityThenTitle)
      .map((check) => toIssueRow(check, impact))
  );
  return ISSUE_STATUSES.map(({ status, label }) => ({
    status,
    label,
    issues: rows.filter((row) => row.status === status),
  })).filter((group) => group.issues.length > 0);
}

/**
Every issue in the order views list them.
*/
export function listIssues(checks: readonly CheckResult[]): IssueRow[] {
  return groupIssues(checks).flatMap((group) => group.issues);
}

function buildFindingSection(
  checks: readonly CheckResult[],
  categories: ReadonlySet<CheckCategory>
): FindingSection {
  const matching = checks.filter((check) => categories.has(check.category));
  return {
    issueGroups: groupIssues(matching),
    successfulChecks: matching
      .filter((check) => check.severity === 'pass')
      .toSorted((a, b) => a.title.localeCompare(b.title)),
    unverified: matching.filter((check) => check.unverified === true).length,
  };
}

function buildExportSection(section: FindingSection): ExportCategorySection {
  return {
    issues: section.issueGroups.flatMap((group) => group.issues),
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
      unverified: check.unverified === true,
    }))
    .toSorted((a, b) => Number(b.unverified) - Number(a.unverified));
}

function buildObservations(result: ScanResult): Observation[] {
  return result.checks
    .filter((check) => check.severity === 'info')
    .map(({ id, category, title, detail }) => ({ id, category, title, detail: detail ?? null }));
}

function buildNetworkData(result: ScanResult): ExportNetworkData {
  const capturedRequests = result.payload.capturedRequests.filter(
    (request) => request.type !== 'other' || readAdyenEndpoint(request.url) !== null
  );

  return { capturedRequests, documentHeaders: result.payload.documentHeaders };
}

/**
Counts what became of every check the scan ran.
*/
export function summarizeCoverage({
  checks,
}: {
  readonly checks: readonly CheckResult[];
}): ScanCoverage {
  const count = (isCounted: (check: CheckResult) => boolean): number =>
    checks.filter(isCounted).length;
  const unverified = count((check) => check.unverified === true);
  return {
    run: checks.length,
    passed: count((check) => check.severity === 'pass'),
    findings: count(isIssue),
    unverified,
    notApplicable: count((check) => check.severity === 'skip') - unverified,
    observations: count((check) => check.severity === 'info'),
  };
}

/**
Where and how completely a scan read the page, for the line every view stamps its results with.
*/
interface ScanStamp {
  /**
  Host and path of the scanned page, without its query or fragment.
  */
  readonly location: string;
  readonly configCapture: string;
}

/**
Describes the page a result belongs to and how much checkout configuration the scan captured.
*/
export function describeScan(result: ScanResult): ScanStamp {
  const { page } = result.payload;
  let configCapture = 'Checkout config not captured';
  if (hasCompleteCheckoutConfig(page)) {
    configCapture = 'Checkout config captured whole';
  } else if (hasCapturedCheckoutConfig(page)) {
    configCapture = 'Checkout config captured in part';
  }
  const url = URL.parse(result.pageUrl);
  return {
    location: url === null ? result.pageUrl : `${url.host}${url.pathname}`,
    configCapture,
  };
}

/**
The guidance of the SDK presence check when a scan observed no SDK, for the
views that show it in place of results.
*/
export function sdkNotDetectedGuidance(result: ScanResult): IssueRow | undefined {
  return listIssues(result.checks).find(({ id }) => id === 'sdk-detected');
}

/**
A finding whose state changed between two scans.
*/
interface ChangedFinding {
  readonly id: CheckId;
  readonly title: string;
}

/**
How a scan's findings differ from the previous scan of the same page.
*/
interface ScanComparison {
  readonly previousScannedAt: string;
  /**
  Findings of the previous scan whose check now passes.
  */
  readonly resolved: readonly ChangedFinding[];
  /**
  Findings of the previous scan that are no longer reported, but whose check did not pass.
  */
  readonly unconfirmed: readonly ChangedFinding[];
  /**
  Findings the previous scan did not report.
  */
  readonly added: readonly ChangedFinding[];
  readonly stillOpen: number;
}

function isSamePage(a: string, b: string): boolean {
  const first = URL.parse(a);
  const second = URL.parse(b);
  return first !== null && first.origin === second?.origin && first.pathname === second.pathname;
}

/**
Compares a scan with the previous scan of the same page, by check ID. A
finding counts as resolved only when its check now passes; one that is merely
no longer reported, such as a check the scan could not verify this time, is
listed apart. Returns null for scans of different pages.
*/
export function compareScans(previous: ScanResult, current: ScanResult): ScanComparison | null {
  if (!isSamePage(previous.pageUrl, current.pageUrl)) return null;
  const before = listIssues(previous.checks);
  const after = listIssues(current.checks);
  const open = new Set(after.map(({ id }) => id));
  const known = new Set(before.map(({ id }) => id));
  const passing = new Set(
    current.checks.filter(({ severity }) => severity === 'pass').map(({ id }) => id)
  );
  const gone = before.filter(({ id }) => !open.has(id));
  const added = after.filter(({ id }) => !known.has(id));
  return {
    previousScannedAt: previous.scannedAt,
    resolved: gone.filter(({ id }) => passing.has(id)),
    unconfirmed: gone.filter(({ id }) => !passing.has(id)),
    added,
    stillOpen: after.length - added.length,
  };
}

interface RawConfigSection {
  readonly title: string;
  readonly text: string;
  /**
  What a field missing from the section means.
  */
  readonly note?: string;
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
      ...(rawConfig.checkoutConfig !== null && {
        note: rawConfig.checkoutConfigComplete
          ? 'AdyenCheckout options were captured whole: a field missing here was not set.'
          : 'Captured in part: a field missing here may still be set.',
      }),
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
      : [
          {
            key: 'region',
            label: 'Region',
            value: summary.region === 'unknown' ? 'Unknown' : summary.region,
          } as const,
        ]),
    { key: 'flow', label: 'Integration Flow', value: INTEGRATION_FLOW_LABELS[summary.flow] },
    { key: 'flavor', label: 'Integration Flavor', value: summary.flavor },
    { key: 'importMethod', label: 'Import Method', value: summary.importMethod },
  ];
}

/**
How each wallet is named, the component types Adyen Web reports it under, and where its script's load result is kept.
*/
const WALLETS: Readonly<
  Record<
    WalletMethod,
    {
      readonly label: string;
      readonly types: readonly string[];
      readonly script: 'applePayScript' | 'googlePayScript';
    }
  >
> = {
  applepay: { label: 'Apple Pay', types: ['applepay'], script: 'applePayScript' },
  googlepay: {
    label: 'Google Pay',
    types: ['googlepay', 'paywithgoogle'],
    script: 'googlePayScript',
  },
};
const SCRIPT_LABELS = { loaded: 'Loaded', blocked: 'Blocked by CSP', failed: 'Failed to load' };

function describeFlag(value: boolean | undefined, yes: string, no: string): string {
  if (value === undefined) return 'Not reported';
  return value ? yes : no;
}

function describeList(values: readonly string[], none: string): string {
  return values.length === 0 ? none : values.join(', ');
}

/**
Summarizes each wallet in each frame where the scan observed it: the browser context, the
wallet's script and button, what a policy blocked, the errors Adyen Web reported for it, and,
for Apple Pay, the domain association file check.
*/
function buildWalletSummaries({ payload }: ScanResult): WalletSummary[] {
  const { applePayDomain, analytics } = payload;
  return (payload.page.walletFrames ?? []).flatMap((frame) =>
    frame.methods.map((method) => {
      const { label, types, script } = WALLETS[method];
      const scriptState = frame[script];
      const blocks = (frame.cspBlocks ?? []).filter((block) => block.method === method);
      const errors = (analytics?.errors ?? []).filter(({ component }) => types.includes(component));
      const where = frame.embedded ? 'checkout iframe' : 'top-level page';
      const host = frame.hostname === '' ? '' : ` on ${frame.hostname}`;
      return {
        title: `${label} in the ${where}${host}`,
        facts: [
          { label: 'Secure context', value: describeFlag(frame.secureContext, 'Yes', 'No') },
          {
            label: 'Payment permission',
            value: describeFlag(frame.paymentAllowed, 'Allowed', 'Denied'),
          },
          {
            label: 'Wallet script',
            value: scriptState === undefined ? 'No load observed' : SCRIPT_LABELS[scriptState],
          },
          {
            label: 'Shown in the page',
            value: frame.shown?.includes(method) === true ? 'Yes' : 'No',
          },
          {
            label: 'Blocked by CSP',
            value: describeList(
              blocks.map(({ directive }) => directive),
              'No block observed'
            ),
          },
          {
            label: 'Errors Adyen Web reported',
            value: describeList(
              errors.map(({ type, code = '' }) => `${type} ${code}`.trim()),
              'None observed'
            ),
          },
          ...(method === 'applepay'
            ? [
                {
                  label: 'Domain association file',
                  value:
                    applePayDomain === undefined
                      ? 'Not checked'
                      : `${applePayDomain.hostname}: ${applePayDomain.message}`,
                },
              ]
            : []),
        ],
      };
    })
  );
}

/**
Projects a scan result into the sections shared by the DevTools panel and reports.
*/
export function buildFindingProjection(result: ScanResult): FindingProjection {
  return {
    bestPractices: buildFindingSection(result.checks, BEST_PRACTICE_CATEGORIES),
    security: buildFindingSection(result.checks, SECURITY_CATEGORIES),
    wallets: {
      ...buildFindingSection(result.checks, WALLET_CATEGORIES),
      summaries: buildWalletSummaries(result),
    },
    observations: buildObservations(result),
    skippedChecks: buildSkippedChecks(result),
    network: buildNetworkData(result),
    rawConfig: buildRawConfigData(result),
  };
}

/**
Builds the JSON report data from the finding projection, with each issue
list flattened in status, impact, severity, then title order.
*/
export function buildReportExportData(result: ScanResult): ReportExportData {
  const projection = buildFindingProjection(result);

  return {
    implementationAttributes: summarizeImplementation(result),
    standardCompliance: result.standardCompliance,
    coverage: summarizeCoverage(result),
    issues: listIssues(result.checks),
    bestPractices: buildExportSection(projection.bestPractices),
    security: buildExportSection(projection.security),
    observations: projection.observations,
    skippedChecks: projection.skippedChecks,
    network: projection.network,
    rawConfig: projection.rawConfig,
  };
}
