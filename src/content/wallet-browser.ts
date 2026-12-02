import { PAGE_GLOBALS, type PageGlobalValues } from '../shared/constants.js';
import type { GooglePayScriptState, WalletBrowserEvidence } from '../shared/types.js';

const GOOGLE_PAY_SCRIPT = /^https:\/\/pay\.google\.com\/gp\/p\/js\/pay\.js(?:[?#]|$)/;
const page = globalThis as typeof globalThis & PageGlobalValues;

function isPayScript(target: EventTarget | null): boolean {
  return target instanceof HTMLScriptElement && GOOGLE_PAY_SCRIPT.test(target.src);
}

/**
Records only the result of loading Google's script, including attempts before a scan starts.
*/
export function observeGooglePayScript(): void {
  let lastState: GooglePayScriptState | undefined;
  function record(state: GooglePayScriptState): void {
    lastState = state;
    page[PAGE_GLOBALS.googlePayScript] = state;
  }

  document.addEventListener(
    'load',
    (event) => {
      if (event.isTrusted && isPayScript(event.target)) record('loaded');
    },
    { capture: true }
  );
  document.addEventListener(
    'error',
    (event) => {
      if (lastState !== 'blocked' && event.isTrusted && isPayScript(event.target)) record('failed');
    },
    { capture: true }
  );
  document.addEventListener('securitypolicyviolation', (event) => {
    if (
      event.isTrusted &&
      event.disposition === 'enforce' &&
      event.effectiveDirective === 'script-src-elem' &&
      (GOOGLE_PAY_SCRIPT.test(event.blockedURI) || isPayScript(event.target))
    ) {
      record('blocked');
    }
  });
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
Reads the frame's effective Chrome policy, including restrictions inherited from ancestors.
*/
export function readWalletBrowser(): WalletBrowserEvidence {
  const { isSecureContext: secureContext } = globalThis;
  const paymentAllowed = readPaymentPermission(document);
  const googlePayScript = page[PAGE_GLOBALS.googlePayScript];
  return {
    ...(typeof secureContext === 'boolean' && { secureContext }),
    ...(typeof paymentAllowed === 'boolean' && { paymentAllowed }),
    ...((googlePayScript === 'loaded' ||
      googlePayScript === 'blocked' ||
      googlePayScript === 'failed') && { googlePayScript }),
  };
}
