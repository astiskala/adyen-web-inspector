import type {
  AdyenWebReleaseInfo,
  FrameExtraction,
  ObservedNetwork,
  ScanBrowser,
} from '../../src/background/scan-browser';
import type { CapturedHeader, FileProbe, PageExtractResult } from '../../src/shared/types';

export interface FakeScanBrowserOptions {
  /**
  Successive extractFrames results; the last one repeats once exhausted.
  */
  readonly extractions?: readonly (readonly FrameExtraction[])[];
  /**
  Raw network traffic the capture reports when stopped.
  */
  readonly network?: Partial<ObservedNetwork>;
  readonly documentHeaders?: CapturedHeader[];
  /**
  Script text served by URL; other scripts are unavailable.
  */
  readonly scriptTexts?: Readonly<Record<string, string>>;
  /**
  What a probe of each file URL returns; other files are unavailable.
  */
  readonly files?: Readonly<Record<string, FileProbe>>;
  readonly release?: AdyenWebReleaseInfo | null;
  readonly tabLoadError?: Error;
  readonly startTime?: number;
}

export interface FakeScanBrowser extends ScanBrowser {
  /**
  Port calls in order, for sequencing assertions.
  */
  readonly calls: string[];
  readonly sleeps: number[];
  networkStops: number;
}

/**
Wraps page extractions as frames; the first is the top frame.
*/
export function framesOf(...pages: readonly (PageExtractResult | null)[]): FrameExtraction[] {
  return pages.map((result, frameId) => ({ frameId, result }));
}

/**
In-memory adapter for the Scan browser port with a virtual clock.
*/
export function createFakeScanBrowser(options: FakeScanBrowserOptions = {}): FakeScanBrowser {
  const extractions = options.extractions ?? [[]];
  let extractionIndex = 0;
  let clock = options.startTime ?? Date.parse('2026-09-28T00:00:00.000Z');
  const network: ObservedNetwork = { responses: [], posts: [], ...options.network };

  const browser: FakeScanBrowser = {
    calls: [],
    sleeps: [],
    networkStops: 0,
    waitForTabComplete: async (tabId) => {
      browser.calls.push(`waitForTabComplete:${tabId}`);
      if (options.tabLoadError !== undefined) throw options.tabLoadError;
    },
    extractFrames: async () => {
      browser.calls.push('extractFrames');
      const frames = extractions[Math.min(extractionIndex, extractions.length - 1)] ?? [];
      extractionIndex += 1;
      return frames;
    },
    captureNetwork: () => {
      browser.calls.push('captureNetwork');
      return {
        stop: (): ObservedNetwork => {
          browser.networkStops += 1;
          return network;
        },
      };
    },
    fetchDocumentHeaders: async (url) => {
      browser.calls.push(`fetchDocumentHeaders:${url}`);
      return options.documentHeaders ?? [];
    },
    fetchScriptText: async (url) => {
      browser.calls.push(`fetchScriptText:${url}`);
      return options.scriptTexts?.[url] ?? null;
    },
    probeFile: async (url) => {
      browser.calls.push(`probeFile:${url}`);
      return options.files?.[url] ?? { status: 'unavailable' };
    },
    getReleaseInfo: async () => {
      browser.calls.push('getReleaseInfo');
      return options.release ?? null;
    },
    sleep: async (ms) => {
      browser.sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
  };
  return browser;
}
