import { describe, expect, it } from 'vitest';
import { calculateHealthScore } from '../../../src/shared/health';
import type { CheckId, CheckResult, Severity } from '../../../src/shared/types';

function makeCheck(id: CheckId, severity: Severity): CheckResult {
  return {
    id,
    category: 'sdk-identity',
    severity,
    title: `${id}-${severity}`,
  };
}

describe('calculateHealthScore', () => {
  it('returns excellent (green) when no fails or warnings', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      makeCheck('sdk-flavor', 'pass'),
      makeCheck('sdk-import-method', 'info'),
      makeCheck('sdk-bundle-type', 'skip'),
    ]);

    expect(health.tier).toBe('excellent');
    expect(health.score).toBe(100);
  });

  it('returns excellent (green) when only notice-level issues exist', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      makeCheck('security-referrer-policy', 'notice'),
    ]);

    expect(health.tier).toBe('excellent');
    expect(health.score).toBe(100);
  });

  it('returns issues (amber) when any warning exists', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      makeCheck('sdk-flavor', 'pass'),
      makeCheck('sdk-import-method', 'pass'),
      makeCheck('version-latest', 'warn'),
    ]);

    expect(health.tier).toBe('issues');
    expect(health.score).toBe(75);
  });

  it('returns issues (amber) when multiple warnings exist', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      makeCheck('version-latest', 'warn'),
      makeCheck('auth-locale', 'warn'),
    ]);

    expect(health.tier).toBe('issues');
    expect(health.score).toBe(33);
  });

  it('returns critical (red) when any failing check is present', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      makeCheck('auth-country-code', 'fail'),
    ]);

    expect(health.tier).toBe('critical');
  });
});

describe('calculateHealthScore without scoreable checks', () => {
  it('scores 100 when every check is informational, a notice, or skipped', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-import-method', 'info'),
      makeCheck('security-referrer-policy', 'notice'),
      makeCheck('sdk-bundle-type', 'skip'),
    ]);

    expect(health).toMatchObject({ score: 100, total: 0, unverified: 0, tier: 'excellent' });
  });

  it('is incomplete, not excellent, when nothing fails or warns but a check could not be verified', () => {
    const health = calculateHealthScore([
      makeCheck('sdk-detected', 'pass'),
      { ...makeCheck('security-csp-present', 'skip'), unverified: true },
      makeCheck('security-hsts', 'skip'),
    ]);

    expect(health).toMatchObject({ score: 100, unverified: 1, tier: 'incomplete' });
  });

  it('keeps the critical and issues tiers when checks could not be verified', () => {
    const unverified = { ...makeCheck('security-csp-present', 'skip'), unverified: true } as const;

    expect(calculateHealthScore([makeCheck('sdk-detected', 'fail'), unverified]).tier).toBe(
      'critical'
    );
    expect(calculateHealthScore([makeCheck('sdk-detected', 'warn'), unverified]).tier).toBe(
      'issues'
    );
  });
});
