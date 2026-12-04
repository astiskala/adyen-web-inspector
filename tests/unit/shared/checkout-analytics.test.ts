import { describe, expect, it } from 'vitest';
import {
  EMPTY_CHECKOUT_ANALYTICS,
  mergeCheckoutAnalytics,
  readCheckoutAnalytics,
  recordAnalyticsBody,
  reportedAnalytics,
} from '../../../src/shared/checkout-analytics';

function rendered(component: string, configData: Record<string, unknown>): unknown {
  return { type: 'rendered', component, configData };
}

describe('recordAnalyticsBody', () => {
  it('keeps the SDK fields of setup and event bodies, later bodies winning per field', () => {
    const setup = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, {
      flavor: 'dropin',
      version: '6.30.0',
      buildType: 'esm',
      sessionId: '',
      referrer: 'https://merchant.example',
      level: 'all',
    });
    const event = recordAnalyticsBody(setup, { version: '6.31.0', sessionId: 'S1', channel: 7 });

    expect(event.sdk).toEqual({
      flavor: 'dropin',
      version: '6.31.0',
      buildType: 'esm',
      sessionId: 'S1',
    });
  });

  it('keeps the latest rendered showPayButton per component and every component named', () => {
    const first = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, {
      info: [
        rendered('paypal', { showPayButton: false, amount: '{"value":100}' }),
        rendered('scheme', { showPayButton: true, _disableClickToPay: true }),
        { type: 'sdkDownloadInitiated', component: 'clicktopay', cdnUrl: 'https://x' },
      ],
    });
    const second = recordAnalyticsBody(first, {
      info: [rendered('paypal', { showPayButton: true })],
    });

    expect(second).toEqual({
      sdk: {},
      rendered: [
        { type: 'scheme', showPayButton: true },
        { type: 'paypal', showPayButton: true },
      ],
      paymentMethods: ['paypal', 'scheme', 'clicktopay'],
    });
  });

  it('names only the event component, not fields Adyen Web does not send', () => {
    const analytics = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, {
      info: [
        {
          type: 'paymentListDisplayed',
          component: 'dropin',
          availablePaymentMethods: [
            { paymentMethodType: 'klarna_paynow', displayMode: 'list' },
            { paymentMethodType: 3 },
            'paypal',
          ],
        },
      ],
    });

    expect(analytics.paymentMethods).toEqual(['dropin']);
  });

  it('ignores stored payment methods, rendered events without showPayButton, and malformed events', () => {
    const analytics = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, {
      info: [
        {
          ...(rendered('scheme', { showPayButton: false }) as object),
          isStoredPaymentMethod: true,
        },
        rendered('ideal', {}),
        { type: 'rendered', component: 'giftcard' },
        { type: 'rendered', component: '', configData: { showPayButton: false } },
        null,
      ],
    });

    expect(analytics).toEqual({
      sdk: {},
      rendered: [],
      paymentMethods: ['scheme', 'ideal', 'giftcard'],
    });
  });

  it('returns the same record for bodies that add nothing', () => {
    const analytics = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, { flavor: 'dropin' });

    expect(recordAnalyticsBody(analytics, { flavor: 'dropin', info: [null] })).toBe(analytics);
    expect(recordAnalyticsBody(analytics, 'text')).toBe(analytics);
    expect(recordAnalyticsBody(analytics, ['flavor'])).toBe(analytics);
  });
});

describe('reportedAnalytics', () => {
  it('returns analytics that report anything, and undefined otherwise', () => {
    const sdkOnly = { ...EMPTY_CHECKOUT_ANALYTICS, sdk: { flavor: 'dropin' } };
    const eventsOnly = { ...EMPTY_CHECKOUT_ANALYTICS, paymentMethods: ['paypal'] };
    const renderedOnly = {
      ...EMPTY_CHECKOUT_ANALYTICS,
      rendered: [{ type: 'paypal', showPayButton: true }],
    };

    expect(reportedAnalytics(EMPTY_CHECKOUT_ANALYTICS)).toBeUndefined();
    expect(reportedAnalytics(sdkOnly)).toBe(sdkOnly);
    expect(reportedAnalytics(eventsOnly)).toBe(eventsOnly);
    expect(reportedAnalytics(renderedOnly)).toBe(renderedOnly);
  });
});

describe('mergeCheckoutAnalytics', () => {
  it('returns undefined when no frame reported analytics', () => {
    expect(mergeCheckoutAnalytics([undefined, undefined])).toBeUndefined();
  });
});

describe('readCheckoutAnalytics', () => {
  it('keeps only well-formed SDK fields and event entries', () => {
    expect(
      readCheckoutAnalytics({
        sdk: { flavor: 'dropin', version: 6, referrer: 'https://x' },
        rendered: [
          { type: 'scheme', showPayButton: true, clickToPayDisabled: true },
          { type: 'paypal', showPayButton: 'no' },
          { type: 7, showPayButton: false },
          null,
        ],
        paymentMethods: ['scheme', 4],
      })
    ).toEqual({
      sdk: { flavor: 'dropin' },
      rendered: [{ type: 'scheme', showPayButton: true }],
      paymentMethods: ['scheme'],
    });
  });

  it('reads anything a page script left behind as empty analytics', () => {
    expect(readCheckoutAnalytics(undefined)).toBe(EMPTY_CHECKOUT_ANALYTICS);
    expect(readCheckoutAnalytics({ sdk: 'x', rendered: 'x', paymentMethods: {} })).toEqual(
      EMPTY_CHECKOUT_ANALYTICS
    );
  });
});

/**
An analytics body in which Drop-in reports the payment methods it did not render.
*/
function listed(types: unknown[]): unknown {
  return {
    info: [
      {
        type: 'paymentListDisplayed',
        component: 'dropin',
        unavailablePaymentMethods: types.map((paymentMethodType) => ({ paymentMethodType })),
      },
    ],
  };
}

describe('errors and unavailable payment methods', () => {
  const apiError = { component: 'applepay', errorType: 'ApiError', code: 422, id: '1' };
  const abandoned = {
    type: 'sdkDownloadAborted',
    component: 'googlepay',
    cdnUrl: 'https://pay.google.com/gp/p/js/pay.js',
  };

  it('keeps each error event and abandoned script download once, and nothing else of them', () => {
    const body = {
      info: [abandoned, abandoned, { type: 'sdkDownloadFailed', component: 'googlepay' }],
      errors: [
        apiError,
        { ...apiError, id: '2' },
        { component: 'scheme', errorType: 'ThreeDS2', code: '700', message: 'm'.repeat(400) },
        { component: 'scheme', errorType: 7 },
        { errorType: 'Network' },
        'not an event',
      ],
    };
    const recorded = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, body);

    expect(recorded.errors).toEqual([
      {
        component: 'googlepay',
        type: 'sdkDownloadAborted',
        message: 'https://pay.google.com/gp/p/js/pay.js',
      },
      { component: 'applepay', type: 'ApiError', code: '422' },
      { component: 'scheme', type: 'ThreeDS2', code: '700', message: 'm'.repeat(300) },
    ]);
    expect(recordAnalyticsBody(recorded, { errors: [apiError], info: 'none' })).toBe(recorded);
    expect(reportedAnalytics({ ...EMPTY_CHECKOUT_ANALYTICS, errors: [] })).toBeDefined();
  });

  it('keeps at most twenty errors', () => {
    const errors = Array.from({ length: 25 }, (_, code) => ({ ...apiError, code }));
    expect(recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, { errors }).errors).toHaveLength(20);
  });

  it('keeps the payment methods Drop-in last reported it did not render', () => {
    const first = recordAnalyticsBody(
      EMPTY_CHECKOUT_ANALYTICS,
      listed(['applepay', 'applepay', 7, ''])
    );
    expect(first.unavailable).toEqual(['applepay']);
    expect(recordAnalyticsBody(first, listed([])).unavailable).toEqual([]);
    const malformed = { type: 'paymentListDisplayed', component: 'dropin' };
    expect(recordAnalyticsBody(first, { info: [malformed, 'x'] }).unavailable).toEqual([
      'applepay',
    ]);
    expect(
      recordAnalyticsBody(first, {
        info: [{ ...malformed, unavailablePaymentMethods: ['googlepay'] }],
      }).unavailable
    ).toEqual([]);
    expect(reportedAnalytics({ ...EMPTY_CHECKOUT_ANALYTICS, unavailable: [] })).toBeDefined();
  });

  it('combines the errors and unavailable methods of several frames, and reads them back', () => {
    const top = recordAnalyticsBody(EMPTY_CHECKOUT_ANALYTICS, { errors: [apiError] });
    const frame = recordAnalyticsBody(
      { ...EMPTY_CHECKOUT_ANALYTICS, unavailable: ['googlepay'] },
      { info: [abandoned], errors: [apiError] }
    );
    const merged = mergeCheckoutAnalytics([top, undefined, frame, top]);

    expect(merged?.errors?.map(({ component }) => component)).toEqual(['applepay', 'googlepay']);
    expect(merged?.unavailable).toEqual(['googlepay']);
    expect(mergeCheckoutAnalytics([EMPTY_CHECKOUT_ANALYTICS])).toEqual(EMPTY_CHECKOUT_ANALYTICS);
    expect(readCheckoutAnalytics(structuredClone(merged))).toEqual(merged);
    expect(
      readCheckoutAnalytics({ errors: [{ component: 'x' }, 7], unavailable: ['applepay', 7] })
    ).toEqual({ ...EMPTY_CHECKOUT_ANALYTICS, unavailable: ['applepay'] });
  });
});
