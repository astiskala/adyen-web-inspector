import type { JSX } from 'preact';
import type { FindingStatus } from '../../shared/export-report.js';
import { InspectorIcon } from './InspectorIcon.js';
import styles from './StatusTag.module.css';
import { cssModule } from './css-module.js';

const s = cssModule(styles);

type Tone = FindingStatus | 'pass' | 'neutral';

/**
Both notice statuses share the notice colours; their labels tell them apart.
*/
function palette(tone: Tone): 'fail' | 'warn' | 'pass' | 'notice' | 'neutral' {
  return tone === 'verify' || tone === 'improve' ? 'notice' : tone;
}

/**
Pairs a plain-text status with a shape and an optional tinted tag.
*/
export function StatusTag({
  tone,
  children,
  plain = false,
}: {
  readonly tone: Tone;
  readonly children: string;
  readonly plain?: boolean;
}): JSX.Element {
  const colours = palette(tone);
  return (
    <span class={s(plain ? 'plain' : 'tag')} data-tone={colours}>
      <InspectorIcon name={colours === 'neutral' ? 'notice' : colours} />
      {children}
    </span>
  );
}
