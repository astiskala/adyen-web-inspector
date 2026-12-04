/**
Chrome adapter for the Scan browser port.
*/

import { probeFile } from '../shared/apple-pay-domain.js';
import { PAGE_GLOBALS } from '../shared/constants.js';
import { EXTRACTION_BLOCKED_ERROR } from '../shared/messages.js';
import type { CapturedHeader, PageExtractResult } from '../shared/types.js';
import { describeError } from '../shared/utilities.js';
import { NetworkRecorder } from './network-recorder.js';
import { getAdyenWebReleaseInfo } from './npm-registry.js';
import type {
  FrameExtraction,
  NetworkCapture,
  ObservedNetwork,
  ScanBrowser,
} from './scan-browser.js';

const HEADER_PROBE_TIMEOUT_MS = 5000;
const SCRIPT_FETCH_TIMEOUT_MS = 2500;

/**
Runs a fetch that is aborted after the timeout; resolves null on any failure.
*/
async function fetchWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  read: (response: Response) => T | null | Promise<T | null>
): Promise<T | null> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await read(await fetch(url, { ...init, signal: controller.signal }));
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeout);
    // Cancels a body the reader left unread; a completed fetch ignores it.
    controller.abort();
  }
}

/**
Requests the checkout document with GET, as the browser loaded it, because
many servers add security headers such as CSP and HSTS only to HTML GET
responses; the body is cancelled once the headers arrive. Only a successful
response for the document's own URL describes the checkout document: an
error page or a redirect target, such as a login page, has other headers.
*/
async function fetchDocumentHeaders(url: string): Promise<CapturedHeader[]> {
  const headers = await fetchWithTimeout(
    url,
    { method: 'GET', credentials: 'include', cache: 'no-store', redirect: 'follow' },
    HEADER_PROBE_TIMEOUT_MS,
    (response) =>
      response.ok && !response.redirected
        ? response.headers
            .entries()
            .map(([name, value]) => ({ name, value }))
            .toArray()
        : null
  );
  return headers ?? [];
}

/**
Fetches a script without credentials; null when it fails or times out.
*/
function fetchScriptText(url: string): Promise<string | null> {
  return fetchWithTimeout(url, { credentials: 'omit' }, SCRIPT_FETCH_TIMEOUT_MS, (response) =>
    response.ok ? response.text() : null
  );
}

/**
Waits until the tab finishes loading, or until the timeout passes.
*/
async function waitForTabComplete(tabId: number, timeoutMs: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId);
  if (tab.status === 'complete') return;

  return new Promise((resolve, reject) => {
    let isSettled = false;
    const timeout = setTimeout(() => {
      isSettled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error(`Tab ${tabId} did not finish loading within ${timeoutMs}ms`));
    }, timeoutMs);

    const listener = (updatedTabId: number, changeInfo: { status?: string }): void => {
      if (!(!isSettled && updatedTabId === tabId && changeInfo.status === 'complete')) {
        return;
      }

      isSettled = true;
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };

    chrome.tabs.onUpdated.addListener(listener);
  });
}

/**
Injected into each frame, so it must stay self-contained. The value is taken,
not just read, so a later extraction that fails cannot return this one again.
*/
function takePageGlobalString(key: string): string | null {
  const value: unknown = Reflect.get(globalThis, key);
  Reflect.deleteProperty(globalThis, key);
  return typeof value === 'string' ? value : null;
}

/**
Page scripts can overwrite the published global, so a value that is not JSON yields no result.
*/
function parseFrameResult(serialized: string | null | undefined): PageExtractResult | null {
  if (serialized === undefined || serialized === null) return null;
  try {
    return JSON.parse(serialized) as PageExtractResult;
  } catch {
    return null;
  }
}

async function extractIn(
  target: chrome.scripting.InjectionTarget
): Promise<chrome.scripting.InjectionResult<string | null>[]> {
  await chrome.scripting.executeScript({ target, files: ['page-extractor.js'], world: 'MAIN' });
  return chrome.scripting.executeScript<[string], string | null>({
    target,
    func: takePageGlobalString,
    args: [PAGE_GLOBALS.pageExtractResultJson],
    world: 'MAIN',
  });
}

/**
Runs the page extractor in every frame of the tab and parses each result.
*/
async function extractFrames(tabId: number): Promise<FrameExtraction[]> {
  let serializedResults: chrome.scripting.InjectionResult<string | null>[];
  try {
    serializedResults = await extractIn({ tabId, allFrames: true });
  } catch (error: unknown) {
    // One frame Chrome cannot inject, such as an error page or a frame that is
    // navigating, rejects the whole call; the top frame alone still gives a result.
    const [topFrame] = await Promise.allSettled([extractIn({ tabId, frameIds: [0] })]);
    if (topFrame.status === 'rejected') {
      throw new Error(`${EXTRACTION_BLOCKED_ERROR} for tab ${tabId}: ${describeError(error)}`, {
        cause: error,
      });
    }
    serializedResults = topFrame.value;
  }

  return serializedResults.map((frame) => ({
    frameId: frame.frameId,
    result: parseFrameResult(frame.result),
  }));
}

/**
Starts recording the tab's network traffic for a Scan.
*/
function captureNetwork(tabId: number): NetworkCapture {
  const recorder = new NetworkRecorder(tabId);
  recorder.start();
  return {
    stop: (): ObservedNetwork => {
      recorder.stop();
      return recorder.result();
    },
  };
}

/**
Chrome adapter: drives a real tab through chrome.tabs, scripting, webRequest, and fetch.
*/
export const chromeScanBrowser: ScanBrowser = {
  waitForTabComplete,
  extractFrames,
  captureNetwork,
  fetchDocumentHeaders,
  fetchScriptText,
  probeFile,
  getReleaseInfo: getAdyenWebReleaseInfo,
  sleep: (ms) =>
    new Promise((resolve) => {
      globalThis.setTimeout(resolve, ms);
    }),
  now: () => Date.now(),
};
