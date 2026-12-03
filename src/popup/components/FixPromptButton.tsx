import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { buildFixPrompt } from '../../shared/fix-prompt.js';
import type { ScanResult } from '../../shared/types.js';
import { InspectorIcon } from './InspectorIcon.js';
import styles from './FixPromptButton.module.css';
import { cssModule } from './css-module.js';

const s = cssModule(styles);

interface Properties {
  /**
  The scan whose findings the prompt asks a coding agent to fix, or null while there is none.
  */
  readonly result: ScanResult | null;
  /**
  Copies the fix prompt for the result; rejects when it cannot.
  */
  readonly onCopy: (result: ScanResult) => Promise<void>;
}

/**
Copies the fix prompt for a scan's findings, says whether that worked, and
says why it is unavailable for a scan that has nothing to fix.
*/
export function FixPromptButton({ result, onCopy }: Properties): JSX.Element {
  const [feedback, setFeedback] = useState('');
  const hasPrompt = useMemo(() => result !== null && buildFixPrompt(result) !== null, [result]);

  async function copy(scan: ScanResult): Promise<void> {
    const [copied] = await Promise.allSettled([onCopy(scan)]);
    setFeedback(copied.status === 'fulfilled' ? 'Copied' : 'Could not copy');
  }

  return (
    <>
      <button
        class="btn"
        disabled={!hasPrompt}
        onClick={
          result === null
            ? undefined
            : (): void => {
                void copy(result);
              }
        }
      >
        <InspectorIcon name="copy" /> Copy fix prompt
      </button>
      <span class={s('feedback')} role="status">
        {result === null || hasPrompt ? feedback : 'No findings to fix'}
      </span>
    </>
  );
}
