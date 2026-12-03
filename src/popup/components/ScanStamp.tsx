import type { JSX } from 'preact';
import { formatScannedAt } from '../../shared/export-metadata.js';
import { describeScan } from '../../shared/export-report.js';
import type { ScanResult } from '../../shared/types.js';

/**
Says which scan a result belongs to: when it ran, to the second, the page it
read, and how much checkout configuration it captured.
*/
export function ScanStamp({ result }: { readonly result: ScanResult }): JSX.Element {
  const { location, configCapture } = describeScan(result);
  return (
    <p class="scanStamp">
      Scanned <time dateTime={result.scannedAt}>{formatScannedAt(result.scannedAt)}</time> ·{' '}
      <code>{location}</code> · {configCapture}
    </p>
  );
}
