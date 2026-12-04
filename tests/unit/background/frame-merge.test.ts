import { describe, expect, it } from 'vitest';
import { mergeFrames } from '../../../src/background/frame-merge';
import type { FrameExtraction } from '../../../src/background/scan-browser';
import type { CheckoutPage, PageExtractResult } from '../../../src/shared/types';
import { readCheckoutField } from '../../../src/shared/scan-evidence';
import {
  makeAdyenMetadata,
  makePageExtract,
  makeScanPayload,
  makeCapturedCheckoutConfig,
  makeCapturedConfig,
} from '../../fixtures/makeScanPayload';
import { framesOf } from '../../fixtures/fakeScanBrowser';

function merge(...frames: (PageExtractResult | null)[]): CheckoutPage {
  return mergeFramesOrThrow(framesOf(...frames));
}

function mergeFramesOrThrow(frames: readonly FrameExtraction[]): CheckoutPage {
  const page = mergeFrames(frames);
  if (page === null) throw new Error('Expected a Checkout page');
  return page;
}

describe('mergeFrames frame selection', () => {
  it('selects a child frame containing checkout configuration', () => {
    const page = merge(
      makePageExtract({
        adyenMetadata: makeAdyenMetadata({ version: '6.30.0' }),
        pageUrl: 'https://merchant.example/',
      }),
      makePageExtract({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
        pageUrl: 'https://merchant.example/embedded-checkout',
        isInsideIframe: true,
      })
    );

    expect(page.pageUrl).toBe('https://merchant.example/embedded-checkout');
    expect(page.checkoutInIframe).toBe(true);
    expect(page.adyenMetadata?.version).toBe('6.30.0');
    expect(page).not.toHaveProperty('isInsideIframe');
  });

  it('prefers top-frame checkout configuration over weaker child-frame signals', () => {
    const page = mergeFramesOrThrow([
      {
        frameId: 4,
        result: makePageExtract({
          adyenMetadata: makeAdyenMetadata(),
          pageUrl: 'https://checkoutshopper-test.adyen.com/internal',
        }),
      },
      {
        frameId: 0,
        result: makePageExtract({
          observedConfig: { captured: makeCapturedCheckoutConfig() },
          pageUrl: 'https://merchant.example/checkout',
        }),
      },
    ]);

    expect(page.pageUrl).toBe('https://merchant.example/checkout');
    expect(page.checkoutInIframe).toBe(false);
  });

  it('ranks frames with Adyen script hints and Adyen iframes above plain frames', () => {
    const page = merge(
      makePageExtract({ pageUrl: 'https://merchant.example/' }),
      makePageExtract({
        scripts: [{ src: 'https://merchant.example/adyen-bundle.js' }],
        iframes: [{ name: 'adyen-card' }],
        pageUrl: 'https://merchant.example/pay',
      })
    );

    expect(page.pageUrl).toBe('https://merchant.example/pay');
  });

  it('uses the top frame when frames have equal signal strength', () => {
    const page = mergeFramesOrThrow([
      { frameId: 2, result: makePageExtract({ pageUrl: 'https://child.example/' }) },
      { frameId: 0, result: makePageExtract({ pageUrl: 'https://merchant.example/' }) },
    ]);

    expect(page.pageUrl).toBe('https://merchant.example/');
    expect(page.checkoutInIframe).toBe(false);
  });

  it('ignores frames that return null and returns null when none produced a result', () => {
    const configured = makePageExtract({
      observedConfig: { captured: makeCapturedCheckoutConfig() },
    });
    expect(merge(null, configured)).toMatchObject({
      checkoutInIframe: true,
    });
    expect(mergeFrames(framesOf(null))).toBeNull();
    expect(mergeFrames([])).toBeNull();
  });
});

describe('mergeFrames field scope', () => {
  it('reads whether the parent is same-origin from the selected checkout frame', () => {
    const page = merge(
      makePageExtract({ pageUrl: 'https://merchant.example/' }),
      makePageExtract({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
        pageUrl: 'https://pay.example/checkout',
        isInsideIframe: true,
        isParentSameOrigin: false,
      })
    );
    expect(page).toMatchObject({ checkoutInIframe: true, isParentSameOrigin: false });
  });

  it('keeps the Bancontact-only signal scoped to the selected checkout document', () => {
    const selected = makePageExtract({
      observedConfig: { captured: makeCapturedCheckoutConfig() },
    });
    const other = makePageExtract({ hasOnlyBancontactFormDOM: true });
    expect(merge(selected, other)).not.toHaveProperty('hasOnlyBancontactFormDOM');
    expect(
      merge({ ...selected, hasOnlyBancontactFormDOM: true }, other).hasOnlyBancontactFormDOM
    ).toBe(true);
  });

  it('keeps legacy checkout API evidence from any frame, not just the selected one', () => {
    const page = merge(
      makePageExtract({ adyenMetadata: makeAdyenMetadata({ version: '6.30.0' }) }),
      makePageExtract({ legacyCheckoutApi: true })
    );
    expect(page.legacyCheckoutApi).toBe(true);
    expect(page.adyenMetadata?.version).toBe('6.30.0');
    expect(merge(makePageExtract())).not.toHaveProperty('legacyCheckoutApi');
  });

  it('reports an embedded checkout even when the top frame scores higher', () => {
    const page = merge(
      makePageExtract({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
      }),
      makePageExtract({ hasDropinDOM: true, pageUrl: 'https://merchant.example/embedded' })
    );

    expect(page.pageUrl).toBe('https://example.com/checkout');
    expect(page.checkoutInIframe).toBe(true);
    expect(page.hasDropinDOM).toBe(true);
  });

  it('does not confuse hosted card fields with a merchant checkout iframe', () => {
    const page = merge(
      makePageExtract({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
      }),
      makePageExtract({
        hasCardDOM: true,
        hasNewCardFormDOM: true,
        apiKeyDetected: true,
        pageUrl: 'https://checkoutshopper-test.adyenpayments.com/card.html',
      })
    );

    expect(page.checkoutInIframe).toBe(false);
    expect(page.hasCardDOM).toBeUndefined();
    expect(page.hasNewCardFormDOM).toBeUndefined();
    expect(page.apiKeyDetected).toBe(true);
  });

  it('merges card form DOM flags from merchant frames', () => {
    const page = merge(
      makePageExtract({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
      }),
      makePageExtract({
        hasCardDOM: true,
        hasNewCardFormDOM: true,
        hasCardHolderNameDOM: true,
        pageUrl: 'https://merchant.example/embedded-card',
      })
    );

    expect(page).toMatchObject({
      hasCardDOM: true,
      hasNewCardFormDOM: true,
      hasCardHolderNameDOM: true,
    });
  });

  it('keeps DOM flags and selected-frame fields of an Adyen-hosted selected frame', () => {
    const page = merge(
      makePageExtract({ pageUrl: 'https://merchant.example/' }),
      makePageExtract({
        hasDropinDOM: true,
        componentMountCount: 1,
        scripts: [{ src: 'https://checkoutshopper-test.adyen.com/sdk.js' }],
        pageUrl: 'https://checkoutshopper-test.adyen.com/dropin.html',
      })
    );

    expect(page).toMatchObject({
      pageUrl: 'https://checkoutshopper-test.adyen.com/dropin.html',
      hasDropinDOM: true,
      componentMountCount: 1,
      checkoutInIframe: false,
    });
  });

  it("merges each configuration slot across frames with the selected frame's values winning", () => {
    const page = merge(
      makePageExtract({
        observedConfig: {
          captured: makeCapturedConfig({ locale: 'nl-NL', clientKey: 'test_TOP' }),
        },
      }),
      makePageExtract({
        observedConfig: {
          captured: makeCapturedConfig({ locale: 'fr-FR', countryCode: 'FR' }),
          component: { onSubmit: 'checkout' },
          inferred: { 'adyen-request': { environment: 'test' }, 'page-json': { locale: 'de-DE' } },
        },
        pageUrl: 'https://merchant.example/embedded',
      })
    );

    expect(page.pageUrl).toBe('https://merchant.example/embedded');
    expect(page).toMatchObject({
      observedConfig: {
        captured: makeCapturedConfig({ locale: 'fr-FR', countryCode: 'FR', clientKey: 'test_TOP' }),
        component: { onSubmit: 'checkout' },
        inferred: { 'adyen-request': { environment: 'test' }, 'page-json': { locale: 'de-DE' } },
      },
    });
  });

  it("proves absence only from the selected checkout's own whole capture", () => {
    const selectedPartial = merge(
      makePageExtract({
        observedConfig: { captured: makeCapturedConfig({ clientKey: 'test_OTHER' }, true) },
        pageUrl: 'https://merchant.example/other-checkout',
      }),
      makePageExtract({
        hasDropinDOM: true,
        observedConfig: { captured: makeCapturedConfig({ locale: 'nl-NL' }) },
        pageUrl: 'https://merchant.example/embedded',
      })
    );
    const selectedComplete = merge(
      makePageExtract({
        hasDropinDOM: true,
        observedConfig: { captured: makeCapturedConfig({ locale: 'nl-NL' }, true) },
      }),
      makePageExtract({
        observedConfig: { captured: makeCapturedConfig({ clientKey: 'test_K' }) },
        pageUrl: 'https://merchant.example/embedded',
      })
    );
    const unconfiguredSelection = merge(
      makePageExtract({ hasDropinDOM: true, pageUrl: 'https://merchant.example/' }),
      makePageExtract({
        observedConfig: { captured: makeCapturedConfig({ clientKey: 'test_K' }, true) },
        pageUrl: 'https://merchant.example/embedded',
      })
    );

    expect(selectedPartial.pageUrl).toBe('https://merchant.example/embedded');
    expect(selectedPartial.observedConfig.captured).toEqual(
      makeCapturedConfig({ locale: 'nl-NL', clientKey: 'test_OTHER' })
    );
    expect(readCheckoutField(makeScanPayload({ page: selectedPartial }), 'countryCode')).toEqual({
      state: 'unobserved',
      reason: 'partial-config',
    });
    expect(selectedComplete.observedConfig.captured).toEqual(
      makeCapturedConfig({ locale: 'nl-NL', clientKey: 'test_K' }, true)
    );
    expect(readCheckoutField(makeScanPayload({ page: selectedComplete }), 'countryCode')).toEqual({
      state: 'absent',
    });
    expect(unconfiguredSelection.observedConfig.captured?.complete).toBe(true);
  });

  it('combines analytics across frames, earlier frames winning per SDK field and component', () => {
    const page = merge(
      makePageExtract(),
      makePageExtract({
        analytics: {
          sdk: { flavor: 'dropin' },
          rendered: [{ type: 'paypal', showPayButton: false }],
          paymentMethods: ['paypal', 'dropin'],
        },
        pageUrl: 'https://merchant.example/a',
      }),
      makePageExtract({
        analytics: {
          sdk: { flavor: 'components', version: '6.30.0' },
          rendered: [
            { type: 'paypal', showPayButton: true },
            { type: 'scheme', showPayButton: true },
          ],
          paymentMethods: ['scheme', 'paypal'],
        },
        pageUrl: 'https://merchant.example/b',
      })
    );

    expect(page.analytics).toEqual({
      sdk: { flavor: 'dropin', version: '6.30.0' },
      rendered: [
        { type: 'paypal', showPayButton: false },
        { type: 'scheme', showPayButton: true },
      ],
      paymentMethods: ['paypal', 'dropin', 'scheme'],
    });
    expect(merge(makePageExtract())).not.toHaveProperty('analytics');
  });

  it('leaves absence unproven when no frame captured options whole', () => {
    const partial = merge(
      makePageExtract({
        observedConfig: {
          captured: makeCapturedConfig({ clientKey: 'test_K' }),
        },
      }),
      makePageExtract({ observedConfig: { component: { locale: 'nl-NL' } } })
    );
    const uncaptured = merge(
      makePageExtract({ observedConfig: { component: { locale: 'nl-NL' } } })
    );

    expect(partial.observedConfig.captured?.complete).toBe(false);
    expect(uncaptured.observedConfig.captured).toBeNull();
  });
});

describe('mergeFrames Adyen Web errors', () => {
  it('lists the errors of every frame once', () => {
    const missing = { name: 'IMPLEMENTATION_ERROR', message: 'Missing merchantId' };
    const invalid = { name: 'NETWORK_ERROR', message: 'Invalid session' };
    const page = merge(
      makePageExtract({ thrownErrors: [missing] }),
      makePageExtract({ thrownErrors: [invalid, missing], isInsideIframe: true })
    );
    expect(page.thrownErrors).toEqual([missing, invalid]);
    expect(merge(makePageExtract())).not.toHaveProperty('thrownErrors');
  });
});
