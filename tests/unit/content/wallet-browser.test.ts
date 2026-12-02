import { afterEach, expect, it, vi } from 'vitest';
import { observeGooglePayScript, readWalletBrowser } from '../../../src/content/wallet-browser';
import { PAGE_GLOBALS } from '../../../src/shared/constants';

const PAY_JS = 'https://pay.google.com/gp/p/js/pay.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, PAGE_GLOBALS.googlePayScript);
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

it('keeps only genuine load and error events for the Google Pay library, and clears a failed attempt on a later success', () => {
  const listen = vi.spyOn(document, 'addEventListener').mockImplementation(() => {});
  observeGooglePayScript();
  function emit(type: string, event: object): void {
    const callback = listen.mock.calls.find(([name]) => name === type)?.[1];
    if (typeof callback !== 'function') throw new TypeError(`No listener for ${type}`);
    callback(event as Event);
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

  Reflect.set(globalThis, PAGE_GLOBALS.googlePayScript, { fake: 'blocked' });
  expect(readWalletBrowser().googlePayScript).toBeUndefined();
});
