/**
Health score calculation logic.

Uses traffic-light (RAG) tiering.
  Red (critical): any failing check.
  Amber (issues): any warning without failures.
  Neutral (incomplete): no failures or warnings, but some checks could not be verified.
  Green (excellent): no failures or warnings, and nothing left unverified.
*/

import { isScored } from './results.js';
import type { CheckResult, HealthScore } from './types.js';

/**
Computes aggregate health metrics and RAG tier from check outcomes.
*/
export function calculateHealthScore(checks: readonly CheckResult[]): HealthScore {
  const scoreable = checks.filter(isScored);
  const passing = scoreable.filter((c) => c.severity === 'pass').length;
  const failing = scoreable.filter((c) => c.severity === 'fail').length;
  const warnings = scoreable.filter((c) => c.severity === 'warn').length;
  const total = scoreable.length;
  const unverified = checks.filter((c) => c.unverified === true).length;

  const score = total === 0 ? 100 : Math.round((passing / total) * 100);

  let tier: HealthScore['tier'];
  if (failing > 0) {
    tier = 'critical';
  } else if (warnings > 0) {
    tier = 'issues';
  } else if (unverified > 0) {
    tier = 'incomplete';
  } else {
    tier = 'excellent';
  }

  return { score, passing, failing, warnings, total, unverified, tier };
}
