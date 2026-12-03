/**
Defines one rule: its stable ID and category, the explanation the check catalog publishes,
the outcomes it can report, and the runner that chooses between them.
*/

import type {
  Check,
  CheckCategory,
  CheckIdsByCategory,
  CheckImpact,
  CheckResult,
  ScanConclusions,
  ScanPayload,
  Severity,
} from '../shared/types.js';
import { getDefaultImpact } from '../shared/results.js';

type NoticeImpact = Extract<CheckImpact, 'low' | 'manual'>;

/**
The outcomes a rule can report, and the impact each issue severity carries. A `fail` is always
high impact. A notice that can carry either impact lists both, and each finding names its own.
*/
export interface CheckOutcomes {
  readonly pass?: true;
  readonly info?: true;
  readonly notice?: NoticeImpact | readonly [NoticeImpact, NoticeImpact];
  readonly warn?: Exclude<CheckImpact, 'manual'>;
  readonly fail?: true;
  readonly skip?: true;
}

/**
What an issue tells the merchant; each field is shown as the check result's field of that name.
*/
interface Finding {
  readonly title: string;
  readonly detail?: string | undefined;
  readonly remediation?: string | undefined;
  readonly docsUrl?: string | undefined;
}

/**
A runner's outcome, before its rule's ID, category, and declared impact are added.
*/
export interface CheckOutcome {
  readonly severity: Severity;
  readonly impact?: CheckImpact;
  readonly title: string;
  readonly detail?: string;
  readonly remediation?: string;
  readonly docsUrl?: string;
}

type NoticeFinding<O extends CheckOutcomes> = O['notice'] extends readonly NoticeImpact[]
  ? Finding & { readonly impact: O['notice'][number] }
  : Finding;

interface OutcomeHelpers<O extends CheckOutcomes> {
  readonly pass: (title: string, detail?: string) => CheckOutcome;
  readonly info: (title: string, detail?: string) => CheckOutcome;
  readonly notice: (finding: NoticeFinding<O>) => CheckOutcome;
  readonly warn: (finding: Finding) => CheckOutcome;
  readonly fail: (finding: Finding) => CheckOutcome;
  readonly skip: (title: string, reason: string) => CheckOutcome;
}

/**
What a runner receives besides the payload: the scan's conclusions, and a helper for each
outcome its rule declares. Helpers shared by several rules take `Pick<CheckContext, …>`.
*/
export type CheckContext<O extends CheckOutcomes = Required<CheckOutcomes>> = ScanConclusions &
  Pick<OutcomeHelpers<O>, keyof O & Severity>;

interface CheckDefinition<Category extends CheckCategory, O extends CheckOutcomes> {
  readonly id: CheckIdsByCategory[Category];
  readonly category: Category;
  /**
  Catalog paragraphs: what evidence the rule reads, what each outcome means, and what it cannot
  verify. Links starting with `/` are relative to the repository root.
  */
  readonly description: readonly [string, ...string[]];
  readonly outcomes: O;
  readonly run: (payload: ScanPayload, context: CheckContext<O>) => CheckOutcome;
}

/**
A registered rule, with the description and outcomes the check catalog is generated from.
*/
export interface DefinedCheck extends Check {
  readonly description: readonly string[];
  readonly outcomes: CheckOutcomes;
}

function toOutcome(
  severity: Severity,
  { title, detail, remediation, docsUrl }: Finding,
  impact?: CheckImpact
): CheckOutcome {
  return {
    severity,
    title,
    ...(detail !== undefined && { detail }),
    ...(remediation !== undefined && { remediation }),
    ...(docsUrl !== undefined && { docsUrl }),
    ...(impact !== undefined && { impact }),
  };
}

const HELPERS = {
  pass: (title: string, detail?: string): CheckOutcome => toOutcome('pass', { title, detail }),
  info: (title: string, detail?: string): CheckOutcome => toOutcome('info', { title, detail }),
  notice: (finding: Finding & { readonly impact?: NoticeImpact }): CheckOutcome =>
    toOutcome('notice', finding, finding.impact),
  warn: (finding: Finding): CheckOutcome => toOutcome('warn', finding),
  fail: (finding: Finding): CheckOutcome => toOutcome('fail', finding),
  skip: (title: string, reason: string): CheckOutcome =>
    toOutcome('skip', { title, detail: reason }),
};

function declaredImpact(severity: Severity, outcomes: CheckOutcomes): CheckImpact | undefined {
  if (severity === 'warn') return outcomes.warn;
  return severity === 'notice' && typeof outcomes.notice === 'string'
    ? outcomes.notice
    : getDefaultImpact(severity);
}

/**
Defines a rule. Its runner can only report the outcomes it declares, and each issue carries the
impact declared for its severity.
*/
export function defineCheck<Category extends CheckCategory, const O extends CheckOutcomes>(
  definition: CheckDefinition<Category, O>
): DefinedCheck {
  const { id, category, description, outcomes, run } = definition;
  return {
    id,
    category,
    description,
    outcomes,
    run: (payload, conclusions): CheckResult => {
      const outcome = run(payload, { ...HELPERS, ...conclusions });
      const impact = outcome.impact ?? declaredImpact(outcome.severity, outcomes);
      return { ...outcome, id, category, ...(impact !== undefined && { impact }) };
    },
  };
}
