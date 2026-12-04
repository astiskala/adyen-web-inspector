import { PAGE_GLOBALS, type PageGlobalValues } from '../shared/constants.js';
import type {
  WalletBrowserEvidence,
  WalletCspBlock,
  WalletMethod,
  WalletScriptState,
} from '../shared/types.js';

type ScriptGlobal = typeof PAGE_GLOBALS.googlePayScript | typeof PAGE_GLOBALS.applePayScript;

/**
The script each wallet loads before Adyen Web offers it, and the page global its load result is kept on.
*/
const WALLET_SCRIPTS: readonly (readonly [RegExp, ScriptGlobal])[] = [
  [/^https:\/\/pay\.google\.com\/gp\/p\/js\/pay\.js(?:[?#]|$)/, PAGE_GLOBALS.googlePayScript],
  [/^https:\/\/applepay\.cdn-apple\.com\/jsapi\//, PAGE_GLOBALS.applePayScript],
];
/**
The hosts only a wallet's own requests go to.
*/
const WALLET_HOSTS: ReadonlyMap<string | undefined, WalletMethod> = new Map([
  ['pay.google.com', 'googlepay'],
  ['applepay.cdn-apple.com', 'applepay'],
]);
const CSP_BLOCK_LIMIT = 20;
const SCRIPT_STATES = ['loaded', 'blocked', 'failed'] as const satisfies WalletScriptState[];
const page = globalThis as typeof globalThis & PageGlobalValues;

function observeScript(address: RegExp, key: ScriptGlobal): void {
  let lastState: WalletScriptState | undefined;
  function record(state: WalletScriptState): void {
    lastState = state;
    page[key] = state;
  }
  function isWalletScript(target: EventTarget | null): boolean {
    return target instanceof HTMLScriptElement && address.test(target.src);
  }

  document.addEventListener(
    'load',
    (event) => {
      if (event.isTrusted && isWalletScript(event.target)) record('loaded');
    },
    { capture: true }
  );
  document.addEventListener(
    'error',
    (event) => {
      if (lastState !== 'blocked' && event.isTrusted && isWalletScript(event.target)) {
        record('failed');
      }
    },
    { capture: true }
  );
  document.addEventListener('securitypolicyviolation', (event) => {
    if (
      event.isTrusted &&
      event.disposition === 'enforce' &&
      event.effectiveDirective === 'script-src-elem' &&
      (address.test(event.blockedURI) || isWalletScript(event.target))
    ) {
      record('blocked');
    }
  });
}

/**
Records each directive of an enforced policy that blocked a request to a wallet's host.
*/
function observeCspBlocks(): void {
  const blocks: WalletCspBlock[] = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    const method = WALLET_HOSTS.get(URL.parse(event.blockedURI)?.hostname);
    const directive = event.effectiveDirective;
    const isNew =
      method !== undefined &&
      event.isTrusted &&
      event.disposition === 'enforce' &&
      blocks.length < CSP_BLOCK_LIMIT &&
      blocks.every((block) => block.method !== method || block.directive !== directive);
    if (!isNew) return;
    blocks.push({ method, directive });
    page[PAGE_GLOBALS.walletCspBlocks] = [...blocks];
  });
}

/**
Records only the result of loading Google's and Apple's wallet scripts and the policy blocks of
requests to their hosts, including attempts before a scan starts.
*/
export function observeWalletScripts(): void {
  for (const [address, key] of WALLET_SCRIPTS) observeScript(address, key);
  observeCspBlocks();
}

interface DocumentWithFeaturePolicy extends Document {
  readonly featurePolicy?: { readonly allowsFeature: (feature: string) => boolean };
}

function readPaymentPermission(pageDocument: DocumentWithFeaturePolicy): boolean | undefined {
  try {
    return pageDocument.featurePolicy?.allowsFeature('payment');
  } catch {
    // The page can replace the browser's policy API.
    return undefined;
  }
}

/**
A page script can overwrite the global, so only a known state is read.
*/
function readScriptState(key: ScriptGlobal): WalletScriptState | undefined {
  const state: unknown = page[key];
  return SCRIPT_STATES.find((known) => known === state);
}

/**
A page script can overwrite the global, so only well-formed blocks are read.
*/
function readCspBlocks(): WalletCspBlock[] {
  const blocks: unknown = page[PAGE_GLOBALS.walletCspBlocks];
  return (Array.isArray(blocks) ? blocks : []).flatMap((block: unknown) => {
    const { method, directive } = (block ?? {}) as Partial<Record<keyof WalletCspBlock, unknown>>;
    const wallet = WALLET_HOSTS.values().find((known) => known === method);
    return wallet !== undefined && typeof directive === 'string'
      ? { method: wallet, directive }
      : [];
  });
}

/**
Reads the frame's effective Chrome policy, including restrictions inherited from ancestors.
*/
export function readWalletBrowser(): WalletBrowserEvidence {
  const { isSecureContext: secureContext } = globalThis;
  const paymentAllowed = readPaymentPermission(document);
  const googlePayScript = readScriptState(PAGE_GLOBALS.googlePayScript);
  const applePayScript = readScriptState(PAGE_GLOBALS.applePayScript);
  const cspBlocks = readCspBlocks();
  return {
    ...(typeof secureContext === 'boolean' && { secureContext }),
    ...(typeof paymentAllowed === 'boolean' && { paymentAllowed }),
    ...(googlePayScript !== undefined && { googlePayScript }),
    ...(applePayScript !== undefined && { applePayScript }),
    ...(cspBlocks.length > 0 && { cspBlocks }),
  };
}
