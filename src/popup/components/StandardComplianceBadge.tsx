import type { JSX } from 'preact';
import { STANDARD_COMPLIANCE_COPY } from '../../shared/standard-compliance.js';
import type { ScanResult } from '../../shared/types.js';
import { InspectorIcon } from './InspectorIcon.js';
import styles from './StandardComplianceBadge.module.css';
import { cssModule } from './css-module.js';

const s = cssModule(styles);

interface Properties {
  readonly result: Pick<ScanResult, 'standardCompliance' | 'health'>;
  readonly detailed?: boolean;
}

/**
Displays the browser-visible Standard Drop-in assessment. Only a met
assessment of a scan without fails is shown as a success, and an integration
the assessment does not apply to is shown neutrally rather than as a failure.
*/
export function StandardComplianceBadge({ result, detailed = true }: Properties): JSX.Element {
  const { status, reasons } = result.standardCompliance;
  let tone: 'pass' | 'fail' | 'neutral' = 'neutral';
  if (status === 'not-met') {
    tone = 'fail';
  } else if (status === 'met' && result.health.failing === 0) {
    tone = 'pass';
  }

  return (
    <div class={s('container')} data-tone={tone}>
      <div class={s('header')}>
        <InspectorIcon name={tone === 'neutral' ? 'notice' : tone} />
        <span>{STANDARD_COMPLIANCE_COPY.labels[status]}</span>
      </div>
      {detailed && reasons.length > 0 && (
        <ul class={s('reasons')}>
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {detailed && (
        <p class={s('caveat')}>
          {STANDARD_COMPLIANCE_COPY.caveat} See the{' '}
          <a href={STANDARD_COMPLIANCE_COPY.checklistUrl} target="_blank" rel="noopener noreferrer">
            {STANDARD_COMPLIANCE_COPY.checklistLabel}
          </a>
          {'.'}
        </p>
      )}
    </div>
  );
}
