import { afterEach, describe, expect, it, vi } from 'vitest';
import { chromeScanBrowser } from '../../../src/background/chrome-scan-browser';
import { PAGE_GLOBALS } from '../../../src/shared/constants';
import { makePageExtract } from '../../fixtures/makeScanPayload';

type UpdatedListener = (tabId: number, changeInfo: { status?: string }) => void;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubTabs(status: string): { listeners: Set<UpdatedListener> } {
  const listeners = new Set<UpdatedListener>();
  vi.stubGlobal('chrome', {
    tabs: {
      get: vi.fn().mockResolvedValue({ status }),
      onUpdated: {
        addListener: (listener: UpdatedListener) => listeners.add(listener),
        removeListener: (listener: UpdatedListener) => listeners.delete(listener),
      },
    },
  });
  return { listeners };
}

describe('chromeScanBrowser.waitForTabComplete', () => {
  it('resolves at once for a loaded tab', async () => {
    const { listeners } = stubTabs('complete');

    await expect(chromeScanBrowser.waitForTabComplete(3, 1000)).resolves.toBeUndefined();
    expect(listeners.size).toBe(0);
  });

  it('waits for the tab to finish loading, ignoring other tabs', async () => {
    const { listeners } = stubTabs('loading');
    const loaded = chromeScanBrowser.waitForTabComplete(3, 1000);
    await vi.waitFor(() => {
      expect(listeners.size).toBe(1);
    });

    for (const listener of listeners) listener(4, { status: 'complete' });
    for (const listener of listeners) listener(3, { status: 'loading' });
    expect(listeners.size).toBe(1);
    for (const listener of listeners) listener(3, { status: 'complete' });

    await expect(loaded).resolves.toBeUndefined();
    expect(listeners.size).toBe(0);
  });

  it('rejects when the tab does not load within the timeout', async () => {
    vi.useFakeTimers();
    const { listeners } = stubTabs('loading');
    const loaded = chromeScanBrowser.waitForTabComplete(3, 1000);
    const assertion = expect(loaded).rejects.toThrow('Tab 3 did not finish loading within 1000ms');

    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(listeners.size).toBe(0);
  });
});

describe('chromeScanBrowser.extractFrames', () => {
  it('injects the page extractor into every frame and parses each result', async () => {
    const page = makePageExtract({ pageUrl: 'https://merchant.example/' });
    const executeScript = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { frameId: 0, result: JSON.stringify(page) },
        { frameId: 2, result: null },
        { frameId: 3 },
        { frameId: 4, result: 'overwritten by the page' },
      ]);
    vi.stubGlobal('chrome', { scripting: { executeScript } });

    await expect(chromeScanBrowser.extractFrames(5)).resolves.toEqual([
      { frameId: 0, result: page },
      { frameId: 2, result: null },
      { frameId: 3, result: null },
      { frameId: 4, result: null },
    ]);
    expect(executeScript).toHaveBeenNthCalledWith(1, {
      target: { tabId: 5, allFrames: true },
      files: ['page-extractor.js'],
      world: 'MAIN',
    });
    expect(executeScript).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ args: [PAGE_GLOBALS.pageExtractResultJson], world: 'MAIN' })
    );
  });

  it('takes the serialized extraction from a page global, so a later failed extraction reads nothing', async () => {
    const executeScript = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    await chromeScanBrowser.extractFrames(5);
    const takeGlobal = (executeScript.mock.calls[1]?.[0] as { func: (key: string) => unknown })
      .func;

    Reflect.set(globalThis, PAGE_GLOBALS.pageExtractResultJson, '{"pageUrl":"x"}');
    expect(takeGlobal(PAGE_GLOBALS.pageExtractResultJson)).toBe('{"pageUrl":"x"}');
    expect(takeGlobal(PAGE_GLOBALS.pageExtractResultJson)).toBeNull();
    Reflect.set(globalThis, PAGE_GLOBALS.pageExtractResultJson, 42);
    expect(takeGlobal(PAGE_GLOBALS.pageExtractResultJson)).toBeNull();
    expect(Reflect.has(globalThis, PAGE_GLOBALS.pageExtractResultJson)).toBe(false);
  });

  it('falls back to the top frame when one frame cannot be injected', async () => {
    const page = makePageExtract({ pageUrl: 'https://merchant.example/' });
    const executeScript = vi.fn(
      async ({ target }: { target: { allFrames?: boolean } }): Promise<unknown[]> => {
        if (target.allFrames === true) {
          throw new Error('Cannot access chrome-error://chromewebdata/');
        }
        return [{ frameId: 0, result: JSON.stringify(page) }];
      }
    );
    vi.stubGlobal('chrome', { scripting: { executeScript } });

    await expect(chromeScanBrowser.extractFrames(5)).resolves.toEqual([
      { frameId: 0, result: page },
    ]);
    expect(executeScript).toHaveBeenLastCalledWith(
      expect.objectContaining({ target: { tabId: 5, frameIds: [0] } })
    );
  });

  it('reports injection failures with the tab ID', async () => {
    vi.stubGlobal('chrome', {
      scripting: { executeScript: vi.fn().mockRejectedValue(new Error('Cannot access page')) },
    });

    await expect(chromeScanBrowser.extractFrames(5)).rejects.toThrow(
      'Page extraction script injection failed for tab 5: Cannot access page'
    );
  });
});

describe('chromeScanBrowser.captureNetwork', () => {
  it('observes the tab until stopped', () => {
    const event = (): {
      addListener: ReturnType<typeof vi.fn>;
      removeListener: ReturnType<typeof vi.fn>;
    } => ({
      addListener: vi.fn(),
      removeListener: vi.fn(),
    });
    const webRequest = { onHeadersReceived: event(), onBeforeRequest: event() };
    vi.stubGlobal('chrome', { webRequest });

    const capture = chromeScanBrowser.captureNetwork(5);
    expect(webRequest.onHeadersReceived.addListener).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ tabId: 5 }),
      ['responseHeaders']
    );

    expect(capture.stop()).toEqual({ responses: [], posts: [] });
    expect(webRequest.onHeadersReceived.removeListener).toHaveBeenCalled();
  });
});

describe('chromeScanBrowser clock', () => {
  it('sleeps on a timer and reads the wall clock', async () => {
    vi.useFakeTimers({ now: 1000 });
    const slept = chromeScanBrowser.sleep(500);
    await vi.advanceTimersByTimeAsync(500);

    await expect(slept).resolves.toBeUndefined();
    expect(chromeScanBrowser.now()).toBe(1500);
  });
});

/**
A fetch that never settles until its abort signal fires.
*/
function hangingFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(
    (_url: RequestInfo | URL, options?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        options?.signal?.addEventListener(
          'abort',
          () => {
            reject(new DOMException('Request timed out', 'AbortError'));
          },
          { once: true }
        );
      })
  );
}

describe('chromeScanBrowser.fetchDocumentHeaders', () => {
  it('reads the headers of a GET request, as the browser loaded the page, then cancels the body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<html>…</html>', {
        headers: {
          'content-security-policy': "default-src 'self'",
          'content-type': 'text/html',
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      chromeScanBrowser.fetchDocumentHeaders('https://merchant.example/checkout')
    ).resolves.toEqual([
      { name: 'content-security-policy', value: "default-src 'self'" },
      { name: 'content-type', value: 'text/html' },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://merchant.example/checkout',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        redirect: 'follow',
      })
    );
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal?.aborted).toBe(true);
  });

  it('returns no headers when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(
      chromeScanBrowser.fetchDocumentHeaders('https://merchant.example/checkout')
    ).resolves.toEqual([]);
  });

  it('ignores error and redirected responses, which describe another document', async () => {
    const redirected = new Response(null, { headers: { 'content-security-policy': 'login' } });
    Object.defineProperty(redirected, 'redirected', { value: true });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 500, headers: { 'x-frame-options': 'DENY' } })
      )
      .mockResolvedValueOnce(redirected);
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      chromeScanBrowser.fetchDocumentHeaders('https://merchant.example/checkout')
    ).resolves.toEqual([]);
    await expect(
      chromeScanBrowser.fetchDocumentHeaders('https://merchant.example/checkout')
    ).resolves.toEqual([]);
  });

  it('returns no headers when the request times out', async () => {
    vi.useFakeTimers();
    const fetchMock = hangingFetch();
    vi.stubGlobal('fetch', fetchMock);

    const headers = chromeScanBrowser.fetchDocumentHeaders('https://merchant.example/checkout');
    await vi.advanceTimersByTimeAsync(5000);

    await expect(headers).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
describe('chromeScanBrowser.fetchScriptText', () => {
  it('fetches script text without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('adyen-web 6.9.1'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      chromeScanBrowser.fetchScriptText('https://merchant.example/main.js')
    ).resolves.toBe('adyen-web 6.9.1');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://merchant.example/main.js',
      expect.objectContaining({ credentials: 'omit' })
    );
  });

  it('resolves null for error responses and timeouts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('ignored', { status: 500 })));
    await expect(chromeScanBrowser.fetchScriptText('https://merchant.example/a.js')).resolves.toBe(
      null
    );

    vi.useFakeTimers();
    vi.stubGlobal('fetch', hangingFetch());
    const text = chromeScanBrowser.fetchScriptText('https://merchant.example/b.js');
    await vi.advanceTimersByTimeAsync(2500);
    await expect(text).resolves.toBeNull();
  });
});

describe('chromeScanBrowser.probeFile', () => {
  it('requests a file without credentials or following a redirect', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('missing', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(chromeScanBrowser.probeFile('https://shop.merchant.com/file')).resolves.toEqual({
      status: 'http',
      code: 404,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://shop.merchant.com/file',
      expect.objectContaining({ credentials: 'omit', redirect: 'manual' })
    );
  });
});
