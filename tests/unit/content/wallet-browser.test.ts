import { afterEach, expect, it, vi } from 'vitest';
import { observeWalletScripts, readWalletBrowser } from '../../../src/content/wallet-browser';
import { PAGE_GLOBALS } from '../../../src/shared/constants';

const PAY_JS = 'https://pay.google.com/gp/p/js/pay.js';
const APPLE_PAY_SDK = 'https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, PAGE_GLOBALS.googlePayScript);
  Reflect.deleteProperty(globalThis, PAGE_GLOBALS.applePayScript);
  Reflect.deleteProperty(globalThis, PAGE_GLOBALS.walletCspBlocks);
  Reflect.deleteProperty(document, 'featurePolicy');
});

it('reads secure context and effective payment permission without invoking a wallet', () => {
  const allowsFeature = vi.fn().mockReturnValue(false);
  vi.stubGlobal('isSecureContext', true);
  Reflect.set(document, 'featurePolicy', { allowsFeature });
  expect(readWalletBrowser()).toEqual({ secureContext: true, paymentAllowed: false });
  expect(allowsFeature).toHaveBeenCalledWith('payment');
});

it('ignores a page-replaced permissions policy API that cannot be read', () => {
  Reflect.set(document, 'featurePolicy', { allowsFeature: null });
  expect(readWalletBrowser().paymentAllowed).toBeUndefined();
});

it('keeps only genuine load and error events for each wallet script, and clears a failed attempt on a later success', () => {
  const listen = vi.spyOn(document, 'addEventListener').mockImplementation(() => {});
  observeWalletScripts();
  function emit(type: string, event: object): void {
    const callbacks = listen.mock.calls.filter(([name]) => name === type).map(([, call]) => call);
    expect(callbacks.length).toBeGreaterThan(1);
    for (const callback of callbacks) {
      if (typeof callback !== 'function') throw new TypeError(`No listener for ${type}`);
      callback(event as Event);
    }
  }

  const pay = document.createElement('script');
  pay.src = `${PAY_JS}?example=1`;
  const another = document.createElement('script');
  another.src = 'https://pay.google.com/other.js';
  emit('load', { isTrusted: false, target: pay });
  emit('load', { isTrusted: true, target: document });
  emit('load', { isTrusted: true, target: another });
  emit('error', { isTrusted: false, target: pay });
  expect(readWalletBrowser().googlePayScript).toBeUndefined();
  emit('error', { isTrusted: true, target: pay });
  expect(readWalletBrowser().googlePayScript).toBe('failed');

  const violation = {
    isTrusted: true,
    disposition: 'enforce',
    effectiveDirective: 'script-src-elem',
    blockedURI: PAY_JS,
    target: document,
  };
  emit('securitypolicyviolation', { ...violation, isTrusted: false });
  emit('securitypolicyviolation', { ...violation, disposition: 'report' });
  emit('securitypolicyviolation', { ...violation, effectiveDirective: 'connect-src' });
  emit('securitypolicyviolation', { ...violation, blockedURI: another.src });
  expect(readWalletBrowser().googlePayScript).toBe('failed');
  emit('securitypolicyviolation', violation);
  expect(readWalletBrowser().googlePayScript).toBe('blocked');
  emit('error', { isTrusted: true, target: pay });
  expect(readWalletBrowser().googlePayScript).toBe('blocked');
  emit('load', { isTrusted: true, target: pay });
  expect(readWalletBrowser().googlePayScript).toBe('loaded');
  emit('securitypolicyviolation', {
    ...violation,
    blockedURI: 'https://pay.google.com',
    target: pay,
  });
  expect(readWalletBrowser().googlePayScript).toBe('blocked');

  // Apple's script is recorded apart from Google's.
  expect(readWalletBrowser().applePayScript).toBeUndefined();
  const apple = document.createElement('script');
  apple.src = APPLE_PAY_SDK;
  emit('error', { isTrusted: true, target: apple });
  expect(readWalletBrowser()).toMatchObject({
    applePayScript: 'failed',
    googlePayScript: 'blocked',
  });
  emit('securitypolicyviolation', { ...violation, blockedURI: APPLE_PAY_SDK });
  expect(readWalletBrowser().applePayScript).toBe('blocked');
  emit('load', { isTrusted: true, target: apple });
  expect(readWalletBrowser()).toMatchObject({
    applePayScript: 'loaded',
    googlePayScript: 'blocked',
  });

  Reflect.set(globalThis, PAGE_GLOBALS.googlePayScript, { fake: 'blocked' });
  expect(readWalletBrowser().googlePayScript).toBeUndefined();
});

it('records each directive of an enforced policy that blocked a request to a wallet host, once', () => {
  const listen = vi.spyOn(document, 'addEventListener').mockImplementation(() => {});
  observeWalletScripts();
  const violation = { isTrusted: true, disposition: 'enforce', target: document };
  function block(blockedURI: string, effectiveDirective: string, overrides = {}): void {
    for (const [name, callback] of listen.mock.calls) {
      if (name !== 'securitypolicyviolation' || typeof callback !== 'function') continue;
      const event: object = { ...violation, blockedURI, effectiveDirective, ...overrides };
      callback(event as Event);
    }
  }

  expect(readWalletBrowser().cspBlocks).toBeUndefined();
  block('https://pay.google.com/gp/p/ui/payframe', 'frame-src');
  block('https://pay.google.com', 'frame-src');
  block('https://pay.google.com/gp/p/js/pay.js', 'script-src-elem');
  block(APPLE_PAY_SDK, 'connect-src');
  block('https://www.google.com/recaptcha', 'frame-src');
  block('inline', 'script-src-elem');
  block('https://pay.google.com/x', 'img-src', { disposition: 'report' });
  block('https://pay.google.com/x', 'img-src', { isTrusted: false });
  expect(readWalletBrowser().cspBlocks).toEqual([
    { method: 'googlepay', directive: 'frame-src' },
    { method: 'googlepay', directive: 'script-src-elem' },
    { method: 'applepay', directive: 'connect-src' },
  ]);

  for (let index = 0; index < 30; index += 1) block('https://pay.google.com/x', `d-${index}`);
  expect(readWalletBrowser().cspBlocks).toHaveLength(20);

  Reflect.set(globalThis, PAGE_GLOBALS.walletCspBlocks, [
    { method: 'applepay', directive: 'frame-src' },
    { method: 'paypal', directive: 'frame-src' },
    { method: 'applepay', directive: 7 },
    null,
  ]);
  expect(readWalletBrowser().cspBlocks).toEqual([{ method: 'applepay', directive: 'frame-src' }]);
  Reflect.set(globalThis, PAGE_GLOBALS.walletCspBlocks, 'overwritten');
  expect(readWalletBrowser().cspBlocks).toBeUndefined();
});
