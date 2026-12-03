import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeAdyenPayload,
  makeAnalytics,
  makeCapturedConfig,
  makeCheckoutPage,
  makeScanPayload,
  makeVersionInfo,
} from '../../../../fixtures/makeScanPayload';
import type { CheckoutAnalytics, ScanPayload } from '../../../../../src/shared/types';
import { requireCheck } from '../../requireCheck';

const upliftCobadgedVersion = requireCheck(ALL_CHECKS, 'uplift-cobadged-version');

describe('uplift-cobadged-version', () => {
  function cardCheckout(
    detected: string,
    page: Parameters<typeof makeCheckoutPage>[0] = {}
  ): ScanPayload {
    return makeScanPayload({
      page: makeCheckoutPage({
        adyenMetadata: { version: detected },
        observedConfig: { captured: makeCapturedConfig({ clientKey: 'test_X' }, true) },
        hasCardDOM: true,
        ...page,
      }),
      versionInfo: makeVersionInfo({ detected }),
    });
  }

  const cardEvidence: [string, Parameters<typeof makeCheckoutPage>[0], CheckoutAnalytics | null][] =
    [
      [
        'a Custom Card secured fields iframe',
        {
          hasCardDOM: false,
          iframes: [
            {
              src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/securedfields/test_X/5.5.0/securedFields.html',
            },
          ],
        },
        null,
      ],
      [
        'a card component in analytics',
        { hasCardDOM: false },
        makeAnalytics(
          { flavor: 'components' },
          { rendered: [{ type: 'scheme', showPayButton: true }] }
        ),
      ],
      [
        'a card method analytics named',
        { hasCardDOM: false },
        makeAnalytics({ flavor: 'components' }, { paymentMethods: ['bcmc'] }),
      ],
    ];

  it('passes at the minimum supported version', () => {
    expect(upliftCobadgedVersion.run(cardCheckout('6.16.0')).severity).toBe('pass');
  });

  it('passes above the minimum supported version', () => {
    expect(upliftCobadgedVersion.run(cardCheckout('6.30.0')).severity).toBe('pass');
  });

  it('skips Components that show no card form, such as an iDEAL-only checkout', () => {
    const result = upliftCobadgedVersion.run(cardCheckout('6.15.9', { hasCardDOM: false }));
    expect(result.severity).toBe('skip');
    expect(result.detail).toContain('No card form');
  });

  it.each(cardEvidence)('applies to Components with %s', (_label, page, analytics) => {
    const payload = { ...cardCheckout('6.15.9', page), analytics };
    expect(upliftCobadgedVersion.run(payload).severity).toBe('fail');
  });

  it('skips a card checkout whose SDK version cannot be detected', () => {
    const payload = { ...cardCheckout('6.15.9'), versionInfo: makeVersionInfo({ detected: null }) };
    expect(upliftCobadgedVersion.run(payload).detail).toBe(
      'Could not determine the current SDK version.'
    );
  });

  it('applies to Drop-in without card evidence, because Drop-in renders only the selected method', () => {
    const payload = cardCheckout('6.15.9', { hasCardDOM: false, hasDropinDOM: true });
    expect(upliftCobadgedVersion.run(payload).severity).toBe('fail');
  });

  it('fails below the minimum supported version', () => {
    const payload = cardCheckout('6.15.9');
    const result = upliftCobadgedVersion.run(payload);
    expect(result.severity).toBe('fail');
    expect(result.docsUrl).toBe('https://docs.adyen.com/uplift/uplift-requirements/');
  });

  it('skips when the SDK version cannot be detected', () => {
    const payload = makeScanPayload({
      versionInfo: makeVersionInfo({ detected: null }),
    });
    expect(upliftCobadgedVersion.run(payload).severity).toBe('skip');
  });

  it('does not fail for a versioned SDK with no active checkout', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { version: '6.15.9' } }),
      versionInfo: makeVersionInfo({ detected: '6.15.9' }),
    });
    expect(upliftCobadgedVersion.run(payload).severity).toBe('skip');
  });

  it('skips a custom integration not covered by the Drop-in/Components rule', () => {
    const payload = makeAdyenPayload(
      {},
      {},
      {
        analytics: makeAnalytics({ flavor: 'custom' }),
        versionInfo: makeVersionInfo({ detected: '6.15.9' }),
      }
    );
    expect(upliftCobadgedVersion.run(payload).severity).toBe('skip');
  });
});
