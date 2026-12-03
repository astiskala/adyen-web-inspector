/**
Tab state — everything the extension remembers about one tab: the passive
detector's checkout activity, the stored scan result, and the Scan in
flight. It owns the storage key scheme, the badge, and the lifecycle rules:
one Scan per page at a time, and navigation discards the tab's state and any
pending Scan, whose result would describe a page that is gone.

Every transition ends by publishing the tab's whole snapshot, so open views
render what the tab state holds instead of rebuilding it from events. Each
tab's transitions and reads run in order, so a navigation reset and a
finishing Scan cannot interleave. The module reaches Chrome only through its
port.
*/

import {
  HEALTH_TIER_COLORS,
  STATUS_COLORS,
  STORAGE_CHECKOUT_ACTIVITY_PREFIX,
  STORAGE_SCAN_RESULT_PREFIX,
  STORAGE_VERSION_PREFIX,
} from '../shared/constants.js';
import {
  EMPTY_TAB_SNAPSHOT,
  MSG_TAB_STATE_CHANGED,
  type BswToUiMessage,
  type CheckoutActivity,
  type TabScanStatus,
  type TabSnapshot,
} from '../shared/messages.js';
import type { ScanResult } from '../shared/types.js';
import { describeError, isScanResult } from '../shared/utilities.js';

/**
A badge on the extension's action icon for one tab.
*/
interface TabBadge {
  readonly text: string;
  readonly color: string;
}

/**
Everything the tab state needs from the browser.
*/
export interface TabStateBrowser {
  /**
  Reads session-scoped values; missing keys are omitted.
  */
  read: (keys: readonly string[]) => Promise<Readonly<Record<string, unknown>>>;
  write: (items: Readonly<Record<string, unknown>>) => Promise<void>;
  remove: (keys: readonly string[]) => Promise<void>;
  /**
  Shows a badge on the tab's action icon, or clears it when null.
  */
  setBadge: (tabId: number, badge: TabBadge | null) => void;
  /**
  Notifies open popups and DevTools panels.
  */
  notify: (message: BswToUiMessage) => void;
  /**
  Asks the passive detectors in the tab's frames, if any, to report their checkout activity.
  */
  requestCheckoutActivity: (tabId: number) => void;
}

/**
Runs a Scan of the tab's current page.
*/
type RunScan = (tabId: number) => Promise<ScanResult>;

interface TabState {
  /**
  The passive detector saw a mounted Drop-in, Component, or Adyen iframe.
  */
  checkoutActivityDetected: (tabId: number, version?: string, frameId?: number) => Promise<void>;
  /**
  The frame's detector no longer sees checkout; the tab keeps it while another frame does.
  */
  checkoutActivityCleared: (tabId: number, frameId?: number) => Promise<void>;
  /**
  Scans the tab unless a Scan of its current page is already running.
  */
  requestScan: (tabId: number) => Promise<void>;
  /**
  The tab started loading a document: its state and any pending Scan are discarded.
  */
  navigated: (tabId: number) => Promise<void>;
  /**
  The tab finished loading. Same-document navigations reset the state but
  keep the page's detector, so the document now showing reports again.
  */
  loaded: (tabId: number) => Promise<void>;
  removed: (tabId: number) => Promise<void>;
  /**
  Reads the tab's snapshot after its pending transitions.
  */
  read: (tabId: number) => Promise<TabSnapshot>;
}

interface TabRuntime {
  readonly tabId: number;
  /**
  Incremented when the tab's page goes away, so a pending Scan can tell it is stale.
  */
  generation: number;
  scan: TabScanStatus;
  queue: Promise<unknown>;
}

type ScanOutcome = { readonly result: ScanResult } | { readonly error: unknown };

const TOP_FRAME_ID = 0;
const IDLE: TabScanStatus = { state: 'idle' };
const RUNNING: TabScanStatus = { state: 'running' };
const SCANNING_BADGE: TabBadge = { text: '…', color: STATUS_COLORS.warn };
/**
Neutral, because nothing has been checked yet: a tick or green would read as a pass.
*/
const ACTIVITY_BADGE: TabBadge = { text: '•', color: STATUS_COLORS.neutral };
const NO_CHECKOUT_BADGE: TabBadge = { text: '?', color: STATUS_COLORS.neutral };

function resultKey(tabId: number): string {
  return `${STORAGE_SCAN_RESULT_PREFIX}${tabId}`;
}

function activityKey(tabId: number): string {
  return `${STORAGE_CHECKOUT_ACTIVITY_PREFIX}${tabId}`;
}

function versionKey(tabId: number): string {
  return `${STORAGE_VERSION_PREFIX}${tabId}`;
}

function tabKeys(tabId: number): string[] {
  return [resultKey(tabId), activityKey(tabId), versionKey(tabId)];
}

/**
A running Scan decides the badge, then a stored result, then checkout activity.
*/
function badgeFor({ result, checkoutActivity, scan }: TabSnapshot): TabBadge | null {
  if (scan.state === 'running') return SCANNING_BADGE;
  if (result !== null) {
    if (result.sdkSupport.status === 'unsupported') return { text: '!', color: STATUS_COLORS.warn };
    if (!result.sdkPresence.detected) return null;
    // A score for a page without an active checkout would grade checks that had nothing to read.
    return result.attributes.checkoutActivity
      ? { text: result.health.score.toString(), color: HEALTH_TIER_COLORS[result.health.tier] }
      : NO_CHECKOUT_BADGE;
  }
  return checkoutActivity.detected ? ACTIVITY_BADGE : null;
}

/**
The frames whose detector reports checkout, such as a merchant iframe that renders it.
*/
function readActiveFrames(stored: Readonly<Record<string, unknown>>, tabId: number): number[] {
  const frames = stored[activityKey(tabId)];
  return Array.isArray(frames) ? frames.filter((frame) => typeof frame === 'number') : [];
}

function readActivity(stored: Readonly<Record<string, unknown>>, tabId: number): CheckoutActivity {
  if (readActiveFrames(stored, tabId).length === 0) return { detected: false };
  const version = stored[versionKey(tabId)];
  return typeof version === 'string' ? { detected: true, version } : { detected: true };
}

/**
Runs a transition after the tab's earlier ones; a failed transition does not block later ones.
*/
function enqueue<T>(tab: TabRuntime, transition: () => T | Promise<T>): Promise<T> {
  const next = runAfter(tab.queue, transition);
  tab.queue = Promise.allSettled([next]);
  return next;
}

async function runAfter<T>(
  previous: Promise<unknown>,
  transition: () => T | Promise<T>
): Promise<T> {
  await previous;
  return transition();
}

async function settleScan(running: Promise<ScanResult>): Promise<ScanOutcome> {
  try {
    return { result: await running };
  } catch (error: unknown) {
    return { error };
  }
}

/**
Creates the tab state over a browser port; `scan` performs the Scan itself.
*/
export function createTabState(browser: TabStateBrowser, scan: RunScan): TabState {
  const tabs = new Map<number, TabRuntime>();

  function runtime(tabId: number): TabRuntime {
    let tab = tabs.get(tabId);
    if (tab === undefined) {
      tab = { tabId, generation: 0, scan: IDLE, queue: Promise.resolve() };
      tabs.set(tabId, tab);
    }
    return tab;
  }

  async function snapshot(tab: TabRuntime): Promise<TabSnapshot> {
    const stored = await browser.read(tabKeys(tab.tabId));
    const result = stored[resultKey(tab.tabId)];
    return {
      result: isScanResult(result) ? result : null,
      checkoutActivity: readActivity(stored, tab.tabId),
      scan: tab.scan,
    };
  }

  function show(tabId: number, current: TabSnapshot): void {
    browser.setBadge(tabId, badgeFor(current));
    browser.notify({ type: MSG_TAB_STATE_CHANGED, tabId, snapshot: current });
  }

  async function publish(tab: TabRuntime): Promise<void> {
    show(tab.tabId, await snapshot(tab));
  }

  /**
  Forgets the tab's page: stored state goes, and any pending Scan becomes stale.
  */
  async function discardPage(tab: TabRuntime): Promise<void> {
    tab.generation += 1;
    tab.scan = IDLE;
    await browser.remove(tabKeys(tab.tabId));
  }

  function startScan(tab: TabRuntime): Promise<number | null> {
    return enqueue(tab, async () => {
      if (tab.scan.state === 'running') return null;
      tab.scan = RUNNING;
      // The Scan must start even if storage cannot be read; its outcome publishes again.
      await Promise.allSettled([publish(tab)]);
      return tab.generation;
    });
  }

  function finishScan(tab: TabRuntime, generation: number, outcome: ScanOutcome): Promise<void> {
    return enqueue(tab, async () => {
      if (tab.generation !== generation) return;
      try {
        if ('error' in outcome) throw outcome.error;
        await browser.write({ [resultKey(tab.tabId)]: outcome.result });
        tab.scan = IDLE;
      } catch (error: unknown) {
        tab.scan = { state: 'failed', error: describeError(error) };
      }
      await publish(tab);
    });
  }

  return {
    checkoutActivityDetected(tabId, version, frameId = TOP_FRAME_ID): Promise<void> {
      const tab = runtime(tabId);
      return enqueue(tab, async () => {
        const frames = readActiveFrames(await browser.read([activityKey(tabId)]), tabId);
        await browser.write({
          [activityKey(tabId)]: [...new Set([...frames, frameId])],
          ...(version !== undefined && { [versionKey(tabId)]: version }),
        });
        await publish(tab);
      });
    },

    checkoutActivityCleared(tabId, frameId = TOP_FRAME_ID): Promise<void> {
      const tab = runtime(tabId);
      return enqueue(tab, async () => {
        const frames = readActiveFrames(await browser.read([activityKey(tabId)]), tabId).filter(
          (frame) => frame !== frameId
        );
        await (frames.length === 0
          ? browser.remove([activityKey(tabId), versionKey(tabId)])
          : browser.write({ [activityKey(tabId)]: frames }));
        await publish(tab);
      });
    },

    async requestScan(tabId): Promise<void> {
      const tab = runtime(tabId);
      const generation = await startScan(tab);
      if (generation === null) return;
      const outcome = await settleScan(scan(tabId));
      await finishScan(tab, generation, outcome);
    },

    navigated(tabId): Promise<void> {
      const tab = runtime(tabId);
      return enqueue(tab, async () => {
        try {
          await discardPage(tab);
        } finally {
          show(tabId, EMPTY_TAB_SNAPSHOT);
        }
      });
    },

    loaded(tabId): Promise<void> {
      // Queued, so the request follows any reset and the report lands after it.
      return enqueue(runtime(tabId), () => {
        browser.requestCheckoutActivity(tabId);
      });
    },

    async removed(tabId): Promise<void> {
      const tab = runtime(tabId);
      tabs.delete(tabId);
      await enqueue(tab, () => discardPage(tab));
    },

    read(tabId): Promise<TabSnapshot> {
      const tab = runtime(tabId);
      return enqueue(tab, () => snapshot(tab));
    },
  };
}
