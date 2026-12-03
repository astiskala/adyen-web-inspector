import type { JSX } from 'preact';
import { HEALTH_TIER_LABELS } from '../../shared/constants.js';
import { summarizeCoverage } from '../../shared/export-report.js';
import type { ScanResult } from '../../shared/types.js';
import { StatusTag } from './StatusTag.js';
import styles from './HealthScore.module.css';
import { cssModule } from './css-module.js';

const s = cssModule(styles);

const TIER_TONES = {
  excellent: 'pass',
  incomplete: 'neutral',
  issues: 'warn',
  critical: 'fail',
} as const;

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
The scan's tier in words and as a status tag.
*/
export function HealthTier({ tier }: { readonly tier: ScanResult['health']['tier'] }): JSX.Element {
  return <StatusTag tone={TIER_TONES[tier]}>{HEALTH_TIER_LABELS[tier]}</StatusTag>;
}

/**
The scan's findings in words: fails and warnings, then what is left to review
and what the scan could not verify.
*/
export function describeFindings(result: ScanResult): string {
  const { failing, warnings, unverified } = result.health;
  const toReview = summarizeCoverage(result).findings - failing - warnings;
  return [
    failing + warnings === 0
      ? 'No fails or warnings'
      : `${plural(failing, 'fail')} · ${plural(warnings, 'warning')}`,
    ...(toReview > 0 ? [`${toReview} to review`] : []),
    ...(unverified > 0 ? [`${unverified} not verified`] : []),
  ].join(' · ');
}

/**
Displays scan health: the tier and the findings in words first, then the
pass ratio and score. The compact view emphasizes the score and coverage.
A scan that saw no active checkout gets no grade.
*/
export function HealthScore({
  result,
  compact = false,
}: {
  readonly result: ScanResult;
  readonly compact?: boolean;
}): JSX.Element {
  if (!result.attributes.checkoutActivity) {
    return (
      <section class={s('container')} data-compact={compact} aria-label="Integration health">
        <div class={s('title')}>Integration health</div>
        <StatusTag tone="neutral" plain>
          No active checkout was inspected
        </StatusTag>
        <p class={s('meta')}>
          {compact
            ? 'Open the payment step and scan again.'
            : 'The Adyen Web SDK is loaded, but no Drop-in or Components checkout was observed on this page, so the scan has no health result. Go to the page where checkout is rendered and scan again.'}
        </p>
      </section>
    );
  }

  const { score, passing, total, tier, unverified } = result.health;
  const tone = TIER_TONES[tier];
  const label = HEALTH_TIER_LABELS[tier];
  const { run } = summarizeCoverage(result);

  return (
    <section class={s('container')} data-compact={compact} aria-label="Integration health">
      <div class={s('title')}>Integration health</div>
      <div class={s('scoreWrap')}>
        {compact && (
          <span class={s('score')}>
            {score}
            <small>/100</small>
          </span>
        )}
        <HealthTier tier={tier} />
        {!compact && <strong class={s('findings')}>{describeFindings(result)}</strong>}
      </div>
      <div
        class={s('bar')}
        data-tone={tone}
        role="meter"
        aria-label="Health score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-valuetext={`${score} of 100, ${label}`}
      >
        <div class={s('fill')} style={`width:${score}%`} />
      </div>
      <p class={s('meta')}>
        {passing} of {total} scored checks pass
        {compact ? (
          unverified > 0 && ` · ${unverified} unverified`
        ) : (
          <>
            {` (${run} run) · score ${score}/100.`}
            {unverified > 0 &&
              ` ${plural(unverified, 'check')} could not be verified; see the skipped checks.`}
            {` Any fail makes the tier ${HEALTH_TIER_LABELS.critical}; otherwise, any warning makes it ${HEALTH_TIER_LABELS.issues}; otherwise, any check that could not be verified makes it ${HEALTH_TIER_LABELS.incomplete}. Findings to verify manually or improve do not affect the tier.`}
          </>
        )}
      </p>
    </section>
  );
}
