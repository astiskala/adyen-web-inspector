import { expect } from 'vitest';
import type { CheckOutcomes, DefinedCheck } from '../../../src/checks/define-check';
import { runChecks } from '../../../src/checks/index';
import type {
  CheckId,
  CheckImpact,
  CheckResult,
  ScanPayload,
  Severity,
} from '../../../src/shared/types';

/**
A check bound to the scan's conclusions for whichever payload it runs on.
*/
interface ConcludedCheck extends Pick<DefinedCheck, 'id' | 'category'> {
  readonly run: (payload: ScanPayload) => CheckResult;
}

/**
The impacts a rule's declaration allows for a severity; empty when it does not declare it.
*/
function declaredImpacts(
  outcomes: CheckOutcomes,
  severity: Severity
): readonly (CheckImpact | undefined)[] {
  const declared = outcomes[severity];
  if (declared === undefined) return [];
  if (severity === 'fail') return ['high'];
  if (typeof declared === 'object' && 'impact' in declared) return [declared.impact];
  return declared === true ? [undefined] : [declared].flat();
}

/**
Runs a check the way a scan does, with the conclusions drawn from the payload, and asserts
that the result is one of the outcomes the rule declares (and the catalog publishes), with a
certainty its warnings declare.
*/
export function runCheck(check: DefinedCheck, payload: ScanPayload): CheckResult {
  const [result] = runChecks(payload, [check]).results;
  if (result === undefined) throw new Error(`Check "${check.id}" produced no result.`);
  expect(
    declaredImpacts(check.outcomes, result.severity),
    `${check.id} reported an undeclared outcome: ${result.severity} (${result.impact ?? 'no impact'})`
  ).toContain(result.impact);
  expect(
    result.severity === 'warn' ? [check.outcomes.warn?.certainty].flat() : [undefined],
    `${check.id} reported an undeclared certainty: ${result.certainty ?? 'none'}`
  ).toContain(result.certainty);
  return result;
}

/**
Finds a check by id in a registry and throws when it is missing.
*/
export function requireCheck(checks: readonly DefinedCheck[], id: CheckId): ConcludedCheck {
  const found = checks.find((check) => check.id === id);
  if (found === undefined) {
    throw new Error(`Expected check "${id}" to be registered.`);
  }
  return { id, category: found.category, run: (payload) => runCheck(found, payload) };
}
