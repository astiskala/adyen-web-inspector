import type { ReportMetadata } from './export-metadata.js';
import { buildReportExportData, type ReportExportData } from './export-report.js';
import type { ScanResult } from './types.js';

interface JsonExportData extends ReportExportData {
  readonly exportedAt: string;
  /**
  True when the result was redacted for sharing before it was exported.
  */
  readonly redacted: boolean;
  readonly reportMetadata: {
    readonly inspectedUrl: string;
    readonly scannedAt: string;
    readonly extensionVersion: string;
    readonly browser: string;
  };
  readonly summary: {
    readonly pageUrl: string;
    readonly scannedAt: string;
    readonly health: ScanResult['health'];
  };
  readonly scanResult: ScanResult;
}

/**
Builds the JSON export payload from the same report sections used by the PDF
export. `isRedacted` records whether the caller passed a result redacted for sharing.
*/
export function buildJsonExport(
  result: ScanResult,
  metadata: ReportMetadata,
  exportedAt: string,
  isRedacted: boolean
): JsonExportData {
  const reportData = buildReportExportData(result);

  return {
    exportedAt,
    redacted: isRedacted,
    reportMetadata: {
      inspectedUrl: result.pageUrl,
      scannedAt: result.scannedAt,
      extensionVersion: metadata.extensionVersion,
      browser: metadata.browser,
    },
    summary: {
      pageUrl: result.pageUrl,
      scannedAt: result.scannedAt,
      health: result.health,
    },
    ...reportData,
    scanResult: result,
  };
}
