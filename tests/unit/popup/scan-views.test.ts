import { h, render, type JSX } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Panel } from '../../../src/devtools/panel/Panel';
import { Popup } from '../../../src/popup/PopupApp';
import type { CheckoutActivity, TabScanStatus, TabSnapshot } from '../../../src/shared/messages';
import type { ScanPayload, ScanResult } from '../../../src/shared/types';
import { makeAdyenPayload, makeScanPayload, makeScanResult } from '../../fixtures/makeScanPayload';

interface Message {
  readonly type: string;
  readonly tabId: number;
  readonly snapshot: TabSnapshot;
}

const harness = {} as {
  host: HTMLDivElement;
  listener: ((message: Message) => void) | undefined;
  sendMessage: ReturnType<typeof vi.fn>;
};

function makeResult(overrides: Partial<ScanResult> = {}): ScanResult {
  return makeScanResult({
    tabId: 3,
    payload: makeAdyenPayload(),
    health: {
      score: 100,
      passing: 1,
      failing: 0,
      warnings: 0,
      total: 1,
      unverified: 0,
      tier: 'excellent',
    },
    ...overrides,
  });
}

function missingSdkResult(): ScanResult {
  return makeScanResult({
    payload: makeScanPayload({ tabId: 3 }),
    scannedAt: '2026-12-03T05:41:23.000Z',
    checks: [
      {
        id: 'sdk-detected',
        category: 'sdk-identity',
        severity: 'notice',
        title: 'Adyen Web SDK was not detected on this page.',
        remediation: 'Verify that the Adyen Web SDK is loaded, then scan again.',
      },
    ],
  });
}

const IDLE: TabScanStatus = { state: 'idle' };

function snapshot(
  result: ScanResult | null,
  checkoutActivity?: CheckoutActivity,
  scan = IDLE
): TabSnapshot {
  return { result, checkoutActivity: checkoutActivity ?? { detected: false }, scan };
}

async function publish(tabSnapshot: TabSnapshot): Promise<void> {
  await act(async () => {
    harness.listener?.({ type: 'TAB_STATE_CHANGED', tabId: 3, snapshot: tabSnapshot });
    await Promise.resolve();
  });
}

function findButton(label: string): HTMLButtonElement | undefined {
  return [...harness.host.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
}

/**
What the view's status regions say, in document order.
*/
function statusText(): string {
  return [...harness.host.querySelectorAll('[role="status"]')]
    .map((status) => status.textContent)
    .join(' ');
}

async function clickButton(label: string): Promise<void> {
  const button = findButton(label);
  expect(button).toBeDefined();
  await act(async () => {
    button?.click();
    await Promise.resolve();
  });
}

async function mount(View: () => JSX.Element): Promise<void> {
  await act(async () => {
    render(h(View, {}), harness.host);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  globalThis.localStorage.clear();
  harness.host = document.createElement('div');
  document.body.append(harness.host);
  harness.listener = undefined;
  harness.sendMessage = vi.fn().mockResolvedValue(null);
  vi.stubGlobal('chrome', {
    tabs: { query: vi.fn().mockResolvedValue([{ id: 3 }]) },
    devtools: { inspectedWindow: { tabId: 3 } },
    runtime: {
      getManifest: () => ({ version: '1.5.0' }),
      sendMessage: harness.sendMessage,
      onMessage: {
        addListener: vi.fn((function_: (message: Message) => void) => {
          harness.listener = function_;
        }),
        removeListener: vi.fn(),
      },
    },
  });
});

afterEach(async () => {
  await act(() => {
    render(null, harness.host);
  });
  harness.host.remove();
  vi.unstubAllGlobals();
});

describe('scan views', () => {
  it.each([Popup, Panel])(
    'hides findings and exports for unsupported results in %s',
    async (View) => {
      for (const version of ['5.72.0', null]) {
        const result = makeScanResult({ tabId: 3, sdkSupport: { status: 'unsupported', version } });
        harness.sendMessage.mockResolvedValue(snapshot(result, { detected: true }));
        await mount(View);
        await publish(snapshot(result, { detected: true }));
        expect(harness.host.textContent).toContain('Adyen Web version outdated');
        expect(harness.host.textContent).toContain(
          version === null ? 'an Adyen Web version earlier than v6' : 'Adyen Web v5.72.0'
        );
        expect(harness.host.textContent).not.toContain('Integration health');
        // The popup leaves the report button out; the panel keeps it in its toolbar, disabled.
        expect(findButton('Open full report')?.disabled ?? true).toBe(true);
        const exports = [...harness.host.querySelectorAll('button')].filter((button) =>
          button.textContent.trim().startsWith('Export ')
        );
        expect(exports.every((button) => button.disabled)).toBe(true);
      }
    }
  );

  it('stores detail and theme changes and restores focus after settings', async () => {
    const system = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => system);
    await mount(Popup);
    const select = async (input: HTMLInputElement | null): Promise<void> => {
      await act(() => {
        input?.click();
      });
    };

    const settingsButton = (): HTMLButtonElement | null =>
      harness.host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]');
    await act(() => {
      settingsButton()?.click();
    });
    const focused = document.activeElement;
    expect(focused?.textContent.trim()).toBe('Back');
    expect(harness.host.querySelector('h1')?.textContent).toBe('Settings');

    const theme = (name: string): HTMLInputElement | null =>
      [...harness.host.querySelectorAll<HTMLInputElement>('input[name="theme"]')].find(
        (input) => input.value === name
      ) ?? null;
    expect(theme('system')?.checked).toBe(true);
    expect(document.documentElement.classList.contains('b-dark-theme')).toBe(false);
    system.matches = true;
    system.dispatchEvent(new Event('change'));
    expect(document.documentElement.classList.contains('b-dark-theme')).toBe(true);
    await select(theme('light'));
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.classList.contains('b-dark-theme')).toBe(false);
    await select(theme('dark'));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.classList.contains('b-dark-theme')).toBe(true);

    const details = harness.host.querySelectorAll<HTMLInputElement>('input[name="detail"]');
    expect(details[0]?.checked).toBe(true);
    await select(details[1] ?? null);
    expect(details[1]?.checked).toBe(true);
    await clickButton('Back');
    expect(document.activeElement).toBe(settingsButton());
    await publish(snapshot(makeResult()));
    expect(harness.host.textContent).toContain('Implementation attributes');

    await act(() => {
      settingsButton()?.click();
    });
    await select(harness.host.querySelector<HTMLInputElement>('input[name="detail"]'));
    await clickButton('Back');
    expect(harness.host.textContent).not.toContain('Implementation attributes');

    await act(() => {
      globalThis.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    });
    expect(document.documentElement.dataset['theme']).toBe('dark');

    for (const value of ['light', 'dark', 'system']) {
      await act(() => {
        globalThis.localStorage.setItem('inspector-theme', value);
        globalThis.dispatchEvent(new StorageEvent('storage', { key: 'inspector-theme' }));
      });
      expect(document.documentElement.dataset['theme']).toBe(value);
    }
  });

  it('keeps the popup version gate and shows a completed scan', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(null, { detected: true, version: '5.67.0' }));
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Adyen Web version outdated');
    });

    await publish(snapshot(makeResult()));
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Re-run scan');
    });
  });

  it('shows a Scan already running when the popup opens', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(null, { detected: true }, { state: 'running' }));
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Scanning…');
    });
    const button = [...harness.host.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Scanning…'
    );
    expect(button?.disabled).toBe(true);
  });

  it('offers a scan when the detector saw checkout activity on a supported version', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(null, { detected: true, version: '6.31.0' }));
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Adyen checkout found on this page');
    });
    expect(harness.host.textContent).toContain('Run scan');
    expect(harness.host.textContent).not.toContain('Export PDF');
    // Nothing has passed before a scan, so the state is not shown as a success.
    expect(harness.host.querySelector<HTMLElement>('[data-tone]')?.dataset['tone']).toBe('neutral');
  });

  it('offers an attempt scan when no checkout activity was detected', async () => {
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('No mounted Adyen checkout found yet');
    });
    expect(harness.host.textContent).toContain('Open the payment step');
    expect(harness.host.textContent).toContain('Reload the tab first');
    expect(harness.host.textContent).toContain('Attempt scan');
  });

  it('shows the scan error view with a retry after a failed scan', async () => {
    await mount(Popup);
    await publish(snapshot(null, undefined, { state: 'failed', error: 'Blocked page' }));

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Scan failed');
    });
    expect(harness.host.textContent).toContain('Reload the page and scan again.');
    expect(harness.host.textContent).not.toContain('Blocked page');
    expect(harness.host.textContent).toContain('Try again');
  });

  it.each([Popup, Panel])('says a page cannot be scanned in %s', async (View) => {
    const error =
      'Page extraction script injection failed for tab 3: Cannot access contents of the page.';
    harness.sendMessage.mockResolvedValue(snapshot(null, undefined, { state: 'failed', error }));
    await mount(View);

    await vi.waitFor(() => {
      expect(statusText()).toContain('This page cannot be scanned.');
    });
  });

  it('gives the generic failure in the popup when the scan request itself fails', async () => {
    await mount(Popup);
    harness.sendMessage.mockRejectedValueOnce(new Error('offline'));
    await clickButton('Attempt scan');

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain(
        'Something went wrong while scanning this page. Reload the page and scan again.'
      );
    });
  });

  it('shows check titles but omits impact labels in Essential', async () => {
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeScanResult({
          tabId: 3,
          checks: [
            {
              id: 'auth-country-code',
              category: 'auth',
              severity: 'fail',
              title: 'Missing country',
            },
            {
              id: 'risk-df-iframe',
              category: 'risk',
              severity: 'warn',
              impact: 'high',
              title: 'No fingerprint',
            },
            { id: 'auth-locale', category: 'auth', severity: 'warn', title: 'Locale missing' },
          ],
        }),
        { detected: true }
      )
    );
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Missing country');
    });
    expect(harness.host.textContent).not.toContain('High impact');
  });

  it.each([
    ['popup', Popup, null],
    ['DevTools panel', Panel, 'Best practices'],
  ] as const)(
    'shows the resolved remediation and documentation in the %s',
    async (_label, View, tab) => {
      const withoutGuidance = makeScanResult({
        tabId: 3,
        checks: [
          { id: 'auth-country-code', category: 'auth', severity: 'fail', title: 'No country' },
        ],
      });
      const remediation =
        'Follow the linked Adyen guidance, apply the configuration change, then rerun the scan.';
      const documentationUrl = 'https://docs.adyen.com/online-payments/web-best-practices/';
      harness.sendMessage.mockResolvedValue(snapshot(withoutGuidance, { detected: true }));

      globalThis.localStorage.setItem('inspector-detail', 'detailed');
      await mount(View);
      if (tab !== null) await clickButton(tab);
      await vi.waitFor(() => {
        expect(harness.host.textContent).toContain(remediation);
      });
      expect([...harness.host.querySelectorAll('a')].map((link) => link.href)).toContain(
        documentationUrl
      );
    }
  );

  it('uses the scan verdict for SDK presence in the DevTools panel', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(missingSdkResult()));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('No Adyen Web SDK observed');
    });
    expect(harness.host.textContent).toMatch(
      /Scan finished 3 Dec 2026, \d\d:41:23 \(05:41:23 UTC\)/
    );
    expect(harness.host.textContent).toContain(
      'Verify that the Adyen Web SDK is loaded, then scan again.'
    );
    expect(harness.host.textContent).toContain('No scan result for this page yet.');
    expect(
      [...harness.host.querySelectorAll('button')].find(
        (button) => button.textContent.trim() === 'Export JSON'
      )?.disabled
    ).toBe(true);
    expect(findButton('Copy fix prompt')?.disabled).toBe(true);
    expect(harness.host.textContent).not.toContain('No findings to fix');
  });

  it('copies the fix prompt for the findings from the DevTools panel toolbar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, 'clipboard');
    });
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeResult({
          checks: [
            {
              id: 'callback-on-error',
              category: 'callbacks',
              severity: 'warn',
              certainty: 'confirmed',
              title: 'onError callback is missing.',
            },
          ],
        })
      )
    );
    await mount(Panel);
    await vi.waitFor(() => {
      expect(findButton('Copy fix prompt')?.disabled).toBe(false);
    });

    await clickButton('Copy fix prompt');

    await vi.waitFor(() => {
      expect(statusText()).toContain('Copied');
    });
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('## Confirmed findings (1)\n\n### 1. onError callback is missing.')
    );
    expect(harness.host.textContent).toContain('The fix prompt is always redacted.');
  });

  it('says why the DevTools panel has no fix prompt for a scan with nothing to fix', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(makeResult()));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(statusText()).toContain('No findings to fix');
    });
    expect(findButton('Copy fix prompt')?.disabled).toBe(true);
  });

  it('renders every DevTools panel tab for a detected result', async () => {
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeScanResult({
          tabId: 3,
          checks: [
            {
              id: 'auth-locale',
              category: 'auth',
              severity: 'warn',
              title: 'Locale missing',
              detail: 'No locale was configured.',
              remediation: 'Set locale.',
              docsUrl: 'https://docs.adyen.com/online-payments/build-your-integration/',
            },
            { id: 'security-https', category: 'security', severity: 'pass', title: 'HTTPS in use' },
            {
              id: '3p-no-sri',
              category: 'third-party',
              severity: 'skip',
              title: 'Third-party SRI — No third-party scripts.',
            },
          ],
        })
      )
    );
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Export JSON');
    });

    const tabs = [
      ['Best practices', 'No locale was configured.'],
      ['Security', 'HTTPS in use'],
      ['Skipped checks', 'No third-party scripts.'],
      ['Network', 'Checkout document headers'],
      ['Extracted config', 'No inferred config captured.'],
      ['Wallets', 'Check Apple Pay domain'],
      ['Overview', 'Implementation attributes'],
    ] as const;
    for (const [tab, text] of tabs) {
      await clickButton(tab);
      expect(harness.host.textContent).toContain(text);
    }

    // Tabs follow the WAI-ARIA tabs pattern: one selected tab in the tab order, arrow keys move.
    const selected = (): HTMLElement | null =>
      harness.host.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const press = async (key: string): Promise<void> => {
      await act(async () => {
        selected()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await Promise.resolve();
      });
    };
    expect(selected()?.textContent).toBe('Overview');
    expect(harness.host.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(
      selected()?.id
    );
    await press('ArrowLeft');
    expect(selected()?.textContent).toBe('Wallets');
    expect(document.activeElement).toBe(selected());
    await press('ArrowRight');
    await press('End');
    expect(selected()?.textContent).toBe('Wallets');
    await press('Home');
    await press('Enter');
    expect(selected()?.textContent).toBe('Overview');
    expect(
      [...harness.host.querySelectorAll<HTMLElement>('[role="tab"]')].filter(
        (tab) => tab.tabIndex === 0
      )
    ).toHaveLength(1);
  });

  it('runs the domain probe only after a hostname and certificate are submitted, before any scan', async () => {
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.fn().mockReturnValue(pending.promise);
    vi.stubGlobal('fetch', fetch);
    await mount(Panel);
    await clickButton('Wallets');
    expect(fetch).not.toHaveBeenCalled();

    const form = harness.host.querySelector('form');
    if (form === null) throw new Error('Missing wallet form');
    const input = form.querySelector('input');
    const select = form.querySelector('select');
    if (input === null || select === null) throw new Error('Missing wallet form fields');
    const submit = (): void => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    };
    input.remove();
    submit();
    form.append(input);
    input.value = 'shop.example.com';
    submit();
    expect(fetch).not.toHaveBeenCalled();

    select.value = 'own';
    await act(() => {
      submit();
    });
    expect(harness.host.textContent).toContain('Checking the association file');
    expect(form.querySelector('fieldset')?.disabled).toBe(true);

    await act(async () => {
      pending.resolve(new Response('merchant file'));
      await pending.promise;
    });
    await vi.waitFor(() => {
      expect(statusText()).toContain('File check passed');
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(form.querySelector('fieldset')?.disabled).toBe(false);
  });

  it('suggests the Apple Pay hostname and certificate from the scan without overwriting an edit', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await mount(Panel);
    await clickButton('Wallets');
    const input = harness.host.querySelector('input');
    const select = harness.host.querySelector('select');
    if (input === null || select === null) throw new Error('Missing wallet form fields');
    const help = harness.host.querySelector('#apple-pay-domain-help');
    expect(input.value).toBe('');
    expect(select.value).toBe('');
    expect(help?.textContent).toContain('After a scan');

    const scanned = makeAdyenPayload({}, { applePayValidatesMerchant: true });
    const payload: ScanPayload = {
      ...scanned,
      page: {
        ...scanned.page,
        walletFrames: [{ methods: ['applepay'], hostname: 'pay.example.com', embedded: true }],
      },
    };
    expect(harness.host.textContent).not.toContain('Wallets in the last scan');
    const walletCheck = {
      id: 'wallet-apple-pay-context',
      category: 'wallets',
      title: 'Verify payment permission for Apple Pay.',
    } as const;
    await publish(
      snapshot(
        makeResult({
          payload,
          checks: [
            { ...walletCheck, severity: 'notice', impact: 'manual' },
            {
              id: 'wallet-csp-blocked',
              category: 'wallets',
              severity: 'pass',
              title: 'No Content Security Policy block of a wallet request was observed.',
            },
          ],
        })
      )
    );
    expect(harness.host.querySelector('caption')?.textContent).toBe(
      'Apple Pay in the checkout iframe on pay.example.com'
    );
    expect(harness.host.textContent).toContain('Shown in the pageNo');
    expect(harness.host.textContent).toContain('Verify payment permission for Apple Pay.');
    expect(harness.host.textContent).toContain(
      'No Content Security Policy block of a wallet request was observed.'
    );
    expect(input.value).toBe('pay.example.com');
    expect(select.value).toBe('own');
    expect(help?.textContent).toContain(
      'a best guess from the last scan, taken from the checkout iframe that runs Apple Pay'
    );
    expect(help?.textContent).toContain('Other hostnames in that scan: example.com.');

    input.value = 'registered.example.com';
    await publish(snapshot(makeResult()));
    expect(harness.host.textContent).toContain(
      'The last scan observed no Apple Pay or Google Pay on this page.'
    );
    expect(harness.host.textContent).not.toContain('No wallet findings');
    await publish(snapshot(makeResult({ payload })));
    expect(harness.host.textContent).toContain('No wallet findings in the checks that ran.');
    await publish(snapshot(null));
    expect(input.value).toBe('registered.example.com');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves DevTools context-invalidation wording after a rejected scan request', async () => {
    await mount(Panel);
    harness.sendMessage.mockRejectedValueOnce(new Error('Extension context invalidated'));
    const button = [...harness.host.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Run scan'
    );
    expect(button).toBeDefined();
    await act(async () => {
      button?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Reload the extension');
    });
  });
});

interface ReportTabStubs {
  readonly create: ReturnType<typeof vi.fn>;
  readonly remove: ReturnType<typeof vi.fn>;
}

/**
Adds what the PDF export needs to the stubbed chrome global.
*/
function stubReportTab(): ReportTabStubs {
  const stubbed = globalThis.chrome as unknown as {
    runtime: Record<string, unknown>;
    tabs: Record<string, unknown>;
    storage?: unknown;
  };
  const create = vi.fn().mockResolvedValue({ id: 9 });
  const remove = vi.fn().mockResolvedValue(undefined);
  stubbed.runtime['getURL'] = (path: string): string => `chrome-extension://id/${path}`;
  stubbed.tabs['create'] = create;
  stubbed.storage = { session: { set: vi.fn().mockResolvedValue(undefined), remove } };
  return { create, remove };
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('DevTools panel states', () => {
  it('offers a scan on a detected checkout and disables exports until results exist', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(null, { detected: true }));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.querySelector('h2')?.textContent).toBe(
        'Adyen checkout found on this page'
      );
    });
    const exports = [...harness.host.querySelectorAll('button')].filter((button) =>
      button.textContent.trim().startsWith('Export ')
    );
    expect(exports.map((button) => button.disabled)).toEqual([true, true]);
  });

  it.each([
    ['a failed scan without a message', '', null],
    ['a failed scan with its message', 'Blocked page', 'Blocked page'],
  ])('explains %s', async (_label, error, details) => {
    harness.sendMessage.mockResolvedValue(snapshot(null, undefined, { state: 'failed', error }));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Reload the page and scan again.');
    });
    // The raw error stays available to the developer, behind a disclosure.
    expect(harness.host.querySelector(':scope details code')?.textContent ?? null).toBe(details);
  });

  it('explains a scan request the runtime rejected', async () => {
    await mount(Panel);
    harness.sendMessage.mockRejectedValueOnce(new Error('offline'));

    await clickButton('Run scan');
    await settle();

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Unable to start scan. Try reloading the page.');
    });
  });

  it('explains a runtime that cannot be reached', async () => {
    harness.sendMessage.mockRejectedValue(new Error('offline'));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain(
        'Unable to communicate with the extension runtime.'
      );
    });
  });

  it('explains a panel without an inspected tab', async () => {
    (globalThis.chrome as unknown as { devtools: unknown }).devtools = {
      inspectedWindow: { tabId: undefined },
    };
    await mount(Panel);

    await clickButton('Run scan');
    await settle();

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain(
        'Unable to communicate with the extension runtime.'
      );
    });
  });

  it('shows a Scan in progress before any result', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(null, undefined, { state: 'running' }));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(harness.host.querySelector('h2')?.textContent).toBe('Scanning this page…');
    });
    const button = [...harness.host.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Scanning…'
    );
    expect(button?.disabled).toBe(true);
  });

  it.each([
    ['Copied', vi.fn().mockResolvedValue(undefined)],
    ['Could not copy', vi.fn().mockRejectedValue(new Error('Clipboard unavailable'))],
  ])('shows %s after copying captured configuration', async (message, writeText) => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, 'clipboard');
    });
    harness.sendMessage.mockResolvedValue(snapshot(makeResult()));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(
        harness.host.querySelector<HTMLButtonElement>('button[aria-selected="true"]')?.textContent
      ).toBe('Overview');
    });
    await clickButton('Extracted config');
    await act(async () => {
      harness.host
        .querySelector<HTMLButtonElement>('button[aria-label="Copy Captured Checkout Fields"]')
        ?.click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(harness.host.querySelector('pre')?.textContent);
    expect(harness.host.textContent).toContain(message);
  });

  it('opens the report and exports the result as JSON and PDF', async () => {
    const report = stubReportTab();
    const createObjectURL = vi.fn(() => 'blob:report');
    const revokeObjectURL = vi.fn();
    const urlStatics = URL as unknown as Record<string, unknown>;
    urlStatics['createObjectURL'] = createObjectURL;
    urlStatics['revokeObjectURL'] = revokeObjectURL;
    onTestFinished(() => {
      Reflect.deleteProperty(urlStatics, 'createObjectURL');
      Reflect.deleteProperty(urlStatics, 'revokeObjectURL');
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    harness.sendMessage.mockResolvedValue(snapshot(makeResult(), { detected: true }));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Export JSON');
    });

    await clickButton('Open full report');
    await settle();
    expect(report.create.mock.lastCall?.[0]).toHaveProperty(
      'url',
      expect.stringMatching(/report\.html\?token=[^&]+$/)
    );

    vi.useFakeTimers({ toFake: ['setTimeout'] });
    await clickButton('Export JSON');
    vi.runAllTimers();
    vi.useRealTimers();
    await clickButton('Export PDF');
    await settle();

    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report');
    expect(report.create.mock.lastCall?.[0]).toHaveProperty(
      'url',
      expect.stringContaining('&print=1')
    );
    click.mockRestore();
  });

  it('keeps the panel usable when the PDF report tab cannot open', async () => {
    const report = stubReportTab();
    report.create.mockRejectedValue(new Error('blocked'));
    harness.sendMessage.mockResolvedValue(snapshot(makeResult(), { detected: true }));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Export PDF');
    });

    await clickButton('Export PDF');
    await settle();

    await vi.waitFor(() => {
      expect(report.remove).toHaveBeenCalled();
    });
    expect(harness.host.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not open the report'
    );
  });
});

describe('popup result states', () => {
  it('says the scan finished without an SDK, with its time and next step, and offers another', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(missingSdkResult()));
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('No Adyen Web SDK observed');
    });
    expect(harness.host.textContent).toMatch(
      /Scan finished 3 Dec 2026, \d\d:41:23 \(05:41:23 UTC\)/
    );
    expect(harness.host.textContent).toContain(
      'Verify that the Adyen Web SDK is loaded, then scan again.'
    );
    await clickButton('Scan again');
    expect(harness.host.textContent).toContain('Scanning…');
  });

  it('shows the scan stamp in Detailed after the findings', async () => {
    globalThis.localStorage.setItem('inspector-detail', 'detailed');
    harness.sendMessage.mockResolvedValue(
      snapshot(makeResult({ pageUrl: 'https://merchant.example/pay?token=secret' }))
    );
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.querySelector('.scanStamp')?.textContent).toMatch(
        /^Scanned 28 Sept? 2026, \d\d:00:00 \(00:00:00 UTC\) · merchant\.example\/pay · Checkout config captured whole$/
      );
    });
    const content = harness.host.textContent;
    expect(content.indexOf('Scanned')).toBeGreaterThan(content.indexOf('Findings'));
  });

  it('gives no health grade to an SDK without an active checkout', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(makeScanResult({ tabId: 3 })));
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('No active checkout was inspected');
    });
    expect(harness.host.querySelector('[role="meter"]')).toBeNull();
  });

  it.each([
    ['Essential', 'essential', 'Missing country'],
    ['Detailed', 'detailed', 'Open in the full report'],
  ])('opens the full report at a finding from %s', async (_label, detail, label) => {
    const report = stubReportTab();
    globalThis.localStorage.setItem('inspector-detail', detail);
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeResult({
          checks: [
            {
              id: 'auth-country-code',
              category: 'auth',
              severity: 'fail',
              title: 'Missing country',
              observed: 'countryCode absent',
            },
          ],
        })
      )
    );
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Missing country');
    });
    if (detail === 'detailed') {
      expect(harness.host.textContent).toContain('Observed: countryCode absent');
    }

    await clickButton(label);
    await settle();

    expect(report.create.mock.lastCall?.[0]).toHaveProperty(
      'url',
      expect.stringContaining('finding=auth-country-code')
    );
  });

  it('summarizes incomplete coverage and keeps manual findings collapsed in Essential', async () => {
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeResult({
          checks: [
            { id: 'auth-locale', category: 'auth', severity: 'pass', title: 'Locale set' },
            {
              id: 'security-https',
              category: 'security',
              severity: 'skip',
              title: 'HTTPS skipped',
            },
            {
              id: 'security-csp-present',
              category: 'security',
              severity: 'skip',
              title: 'CSP skipped',
              unverified: true,
            },
            {
              id: 'security-referrer-policy',
              category: 'security',
              severity: 'notice',
              title: 'Verify the referrer policy',
            },
          ],
          health: {
            score: 100,
            passing: 1,
            failing: 0,
            warnings: 0,
            total: 1,
            unverified: 1,
            tier: 'incomplete',
          },
        })
      )
    );
    await mount(Popup);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('1 of 1 scored checks pass · 1 unverified');
    });
    expect(harness.host.textContent).toContain('Incomplete');
    expect(harness.host.querySelector(':scope [aria-label="Findings"] p')?.textContent).toBe(
      'No fails or warnings'
    );
    expect(harness.host.querySelector('details')?.open).toBe(false);
    expect(harness.host.querySelector('summary')?.textContent).toContain('Verify manually');
    expect(harness.host.querySelector('[data-tone="pass"]')).toBeNull();
  });

  it('opens a full report and lists notices, compliance reasons, and the environment in Detailed', async () => {
    const report = stubReportTab();
    globalThis.localStorage.setItem('inspector-detail', 'detailed');
    const payload = makeAdyenPayload({}, { environment: 'live-in', clientKey: 'live_KEY' });
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeScanResult({
          tabId: 3,
          payload,
          checks: [
            {
              id: 'security-referrer-policy',
              category: 'security',
              severity: 'notice',
              title: 'Referrer-Policy header is not set.',
            },
          ],
          standardCompliance: {
            status: 'unknown',
            reasons: ['Sessions flow could not be confirmed.'],
          },
        }),
        { detected: true }
      )
    );
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Verify manually');
    });

    expect(harness.host.textContent).toContain('Referrer-Policy header is not set.');
    expect(harness.host.textContent).toContain('Standard Drop-in criteria could not be confirmed');
    expect(harness.host.querySelector<HTMLDetailsElement>('details[data-tone]')?.open).toBe(false);
    expect(harness.host.textContent).toContain('Sessions flow could not be confirmed.');
    expect([...harness.host.querySelectorAll('dd')].map((item) => item.textContent)).toContain(
      'live-in'
    );

    await clickButton('Open full report');
    await settle();
    expect(report.create).toHaveBeenCalled();
  });

  it('returns focus to the scan action when a scan the user started finishes', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(makeResult(), { detected: true }));
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Re-run scan');
    });

    findButton('Re-run scan')?.focus();
    await clickButton('Re-run scan');
    expect(harness.host.textContent).toContain('Scanning this page');
    expect(document.activeElement).toBe(document.body);

    await publish(snapshot(makeResult(), { detected: true }));
    expect(findButton('Re-run scan')).toBeDefined();
    expect(document.activeElement).toBe(findButton('Re-run scan'));
  });

  it('leaves focus alone when it moved during the scan or the next view has no scan action', async () => {
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Attempt scan');
    });

    await clickButton('Attempt scan');
    const settings = harness.host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]');
    settings?.focus();
    await publish(snapshot(makeResult(), { detected: true }));
    expect(document.activeElement).toBe(settings);

    findButton('Re-run scan')?.focus();
    await clickButton('Re-run scan');
    await publish(snapshot(null, { detected: true, version: '5.67.0' }));
    expect(harness.host.textContent).toContain('Adyen Web version outdated');
    expect(document.activeElement).toBe(document.body);
  });
});

describe('popup compliance and export failures', () => {
  it('shows a met Standard Drop-in assessment and survives a failed report opening', async () => {
    const report = stubReportTab();
    report.create.mockRejectedValue(new Error('blocked'));
    harness.sendMessage.mockResolvedValue(
      snapshot(makeScanResult({ tabId: 3, standardCompliance: { status: 'met', reasons: [] } }), {
        detected: true,
      })
    );
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Standard Drop-in frontend criteria met');
    });
    expect(
      [...harness.host.querySelectorAll('[data-tone="pass"]')].some((element) =>
        element.textContent.includes('Standard Drop-in frontend criteria met')
      )
    ).toBe(true);

    await clickButton('Open full report');
    await settle();

    await vi.waitFor(() => {
      expect(report.remove).toHaveBeenCalled();
    });
    expect(harness.host.textContent).toContain('Re-run scan');
    expect(harness.host.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not open the report'
    );
  });

  it('keeps a non-applicable Standard Drop-in assessment out of Essential', async () => {
    harness.sendMessage.mockResolvedValue(
      snapshot(
        makeResult({
          standardCompliance: {
            status: 'not-applicable',
            reasons: ['This integration uses Components.'],
          },
        })
      )
    );
    await mount(Popup);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Re-run scan');
    });
    expect(harness.host.textContent).not.toContain('Standard Drop-in');
  });

  it.each([
    [{ status: 'met', reasons: [] }, 1, 'neutral'],
    [{ status: 'not-met', reasons: ['Web Drop-in 6.30.0 or later is required.'] }, 0, 'fail'],
    [{ status: 'not-applicable', reasons: ['This integration uses Components.'] }, 0, 'neutral'],
  ] as const)(
    'shows a %o assessment of a scan with %i fails in the %s tone',
    async (standardCompliance, fails, tone) => {
      globalThis.localStorage.setItem('inspector-detail', 'detailed');
      harness.sendMessage.mockResolvedValue(
        snapshot(
          makeResult({
            standardCompliance,
            health: {
              score: 50,
              passing: 1,
              failing: fails,
              warnings: 0,
              total: 2,
              unverified: 0,
              tier: fails > 0 ? 'critical' : 'excellent',
            },
          })
        )
      );
      await mount(Popup);

      await vi.waitFor(() => {
        const badge = [...harness.host.querySelectorAll<HTMLElement>('[data-tone]')].find(
          (element) => element.textContent.startsWith('Standard Drop-in')
        );
        expect(badge?.dataset['tone']).toBe(tone);
      });
    }
  );
});

function failing(scannedAt: string, checks: ScanResult['checks']): ScanResult {
  return makeResult({
    scannedAt,
    checks,
    health: {
      score: 0,
      passing: 0,
      failing: 1,
      warnings: 0,
      total: 1,
      unverified: 0,
      tier: 'critical',
    },
  });
}

describe('DevTools panel scan identity and evidence', () => {
  const before = failing('2026-12-03T05:41:23.000Z', [
    {
      id: 'callback-on-submit',
      category: 'callbacks',
      severity: 'fail',
      title: 'onSubmit missing',
    },
  ]);
  const after = failing('2026-12-03T05:44:10.000Z', [
    { id: 'callback-on-submit', category: 'callbacks', severity: 'pass', title: 'onSubmit set' },
    { id: 'security-https', category: 'security', severity: 'fail', title: 'No HTTPS' },
  ]);

  it('stamps the shown scan and names what changed since the previous one, across a reload', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(before));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.querySelector('.scanStamp')?.textContent).toMatch(
        /^Scanned 3 Dec 2026, \d\d:41:23 \(05:41:23 UTC\) · example\.com\/checkout · /
      );
    });
    expect(harness.host.textContent).toContain('1 fail · 0 warnings');
    expect(harness.host.textContent).not.toContain('Since the previous scan');

    // The same scan published again, as a new object, is still the first scan.
    await publish(snapshot({ ...before }));
    expect(harness.host.textContent).not.toContain('Since the previous scan');

    // A reload clears the tab's result; the panel still remembers the scan it showed.
    await publish(snapshot(null, { detected: true }));
    expect(harness.host.textContent).toContain('No scan result for this page yet.');
    await publish(snapshot(after));

    const changes = harness.host.querySelector('[aria-label="Changes since the previous scan"]');
    expect(changes?.textContent).toContain('ResolvedonSubmit missing');
    expect(changes?.textContent).toContain('NewNo HTTPS');
    expect(changes?.querySelector('time')?.getAttribute('dateTime')).toBe(before.scannedAt);
  });

  it('follows a finding to the tab that shows its evidence', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(before));
    await mount(Panel);
    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('Best practices');
    });

    await clickButton('Best practices');
    await clickButton('View extracted config');

    expect(harness.host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Extracted config'
    );
  });

  it('gives no tier in the toolbar to an SDK without an active checkout', async () => {
    harness.sendMessage.mockResolvedValue(snapshot(makeScanResult({ tabId: 3 })));
    await mount(Panel);

    await vi.waitFor(() => {
      expect(harness.host.textContent).toContain('No active checkout was inspected');
    });
    expect(harness.host.textContent).not.toContain('Healthy');
  });
});
