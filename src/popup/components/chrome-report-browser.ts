/**
Chrome adapter for report export: session storage for the PDF handoff, the
report tab's own storage to survive a reload, a new tab for the report page,
an anchor download for JSON, and the clipboard for the fix prompt.
*/

import type { ReportBrowser } from '../../shared/report-export.js';

const DOWNLOAD_URL_LIFETIME_MS = 10_000;

/**
Copies through a selection and the copy command, which Chrome still honours
in a DevTools panel, where a permissions policy refuses the Clipboard API.
*/
function copySelection(text: string): void {
  const focused = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;opacity:0';
  document.body.append(field);
  field.focus();
  field.select();
  const isCopied = document.execCommand('copy');
  field.remove();
  if (focused instanceof HTMLElement) focused.focus();
  if (!isCopied) throw new Error('The browser refused to copy.');
}

export const chromeReportBrowser: ReportBrowser = {
  write: (items) => chrome.storage.session.set({ ...items }),
  read: async (key) => {
    const stored = await chrome.storage.session.get(key);
    return stored[key];
  },
  remove: (key) => chrome.storage.session.remove(key),
  keep(key, value) {
    try {
      globalThis.sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // A result too large for the tab's storage is not kept; the report still renders once.
    }
  },
  recall(key) {
    try {
      return JSON.parse(globalThis.sessionStorage.getItem(key) ?? 'null') as unknown;
    } catch {
      return undefined;
    }
  },
  async openExtensionPage(path, parameters) {
    const url = new URL(chrome.runtime.getURL(path));
    for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
    await chrome.tabs.create({ url: url.href });
  },
  download(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, DOWNLOAD_URL_LIFETIME_MS);
  },
  async copy(text) {
    try {
      await globalThis.navigator.clipboard.writeText(text);
    } catch {
      copySelection(text);
    }
  },
  newToken: () => globalThis.crypto.randomUUID(),
  now: () => Date.now(),
  extensionVersion() {
    try {
      return chrome.runtime.getManifest().version;
    } catch {
      return 'Unknown';
    }
  },
};
