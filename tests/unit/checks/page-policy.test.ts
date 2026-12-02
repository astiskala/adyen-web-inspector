import { describe, expect, it } from 'vitest';
import { readDocumentHeader, readPagePolicy } from '../../../src/background/checks/page-policy';
import {
  makeCheckoutPage,
  makeHeader,
  makeScanPayload,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

function policyFor(...csp: string[]): ReturnType<typeof readPagePolicy> {
  const headers = csp.map((value) => makeHeader('Content-Security-Policy', value));
  return readPagePolicy(
    makeScanPayload({
      pageUrl: 'https://merchant.example/checkout',
      documentHeaders: makeDocumentHeaders(headers),
    })
  );
}

describe('readDocumentHeader', () => {
  it('tells an unavailable header from an absent one, joining repeats case-insensitively', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('X-Frame-Options', 'DENY'),
        makeHeader('x-frame-options', 'SAMEORIGIN'),
      ]),
    });

    expect(readDocumentHeader(payload, 'x-frame-options')).toEqual({
      state: 'present',
      value: 'DENY, SAMEORIGIN',
    });
    expect(readDocumentHeader(payload, 'Referrer-Policy')).toEqual({ state: 'absent' });
    expect(
      readDocumentHeader(
        makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }),
        'X-Frame-Options'
      )
    ).toEqual({ state: 'unavailable' });
  });
});

describe('readPagePolicy', () => {
  it('reports unavailable headers and absent policies', () => {
    expect(
      readPagePolicy(makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }))
    ).toEqual({
      status: 'unavailable',
    });
    expect(policyFor()).toEqual({ status: 'absent' });
    expect(policyFor(' , ')).toEqual({ status: 'absent' });
  });

  it('allows a URL only when every enforced policy allows it', () => {
    const policy = policyFor(
      'connect-src https://checkoutshopper-live.adyen.com',
      "img-src 'self', connect-src *"
    );
    if (policy.status !== 'enforced') throw new Error('Expected an enforced policy');

    expect(policy.allows('connect-src', 'https://checkoutshopper-live.adyen.com/v1/')).toBe(true);
    expect(policy.allows('connect-src', 'https://checkoutanalytics-live.adyen.com/v3/')).toBe(
      false
    );
  });

  it('records report-only presence without enforcing its policy', () => {
    const reportOnly = makeHeader(
      'Content-Security-Policy-Report-Only',
      "default-src 'none'; report-to csp"
    );
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([reportOnly]) });
    expect(readPagePolicy(payload)).toEqual({ status: 'absent', reportOnly: true });
    const emptyHeaders = makeDocumentHeaders([
      makeHeader('content-security-policy-report-only', ' '),
    ]);
    const empty = makeScanPayload({ documentHeaders: emptyHeaders });
    expect(readPagePolicy(empty)).toEqual({ status: 'absent' });

    const enforcedHeaders = makeDocumentHeaders([
      reportOnly,
      makeHeader('content-security-policy', 'connect-src *'),
    ]);
    const enforced = readPagePolicy(makeScanPayload({ documentHeaders: enforcedHeaders }));
    if (enforced.status !== 'enforced') throw new Error('Expected an enforced policy');
    expect(enforced.allows('connect-src', 'https://example.com')).toBe(true);
    expect(enforced.declares('report-to')).toBe(false);
  });

  it('treats every source that allows all HTTPS origins as unrestrictive', () => {
    for (const broad of ['https://*', 'HTTP:', 'http://*', '*', 'https:']) {
      const policy = policyFor(`frame-src ${broad}`);
      if (policy.status !== 'enforced') throw new Error('Expected an enforced policy');
      expect(policy.restrictive('frame-src')).toBeUndefined();
    }
    const narrow = policyFor('frame-src https://*.adyen.com');
    if (narrow.status !== 'enforced') throw new Error('Expected an enforced policy');
    expect(narrow.restrictive('frame-src')?.directive).toBe('frame-src');
  });

  it('exposes governing sources, restrictive policies and declared directives', () => {
    const policy = policyFor("default-src 'self'; report-to csp", 'frame-src *');
    if (policy.status !== 'enforced') throw new Error('Expected an enforced policy');

    expect(policy.governing('frame-src').map((governing) => governing?.directive)).toEqual([
      'default-src',
      'frame-src',
    ]);
    expect(policy.restrictive('frame-src')).toEqual({
      directive: 'default-src',
      sources: ["'self'"],
    });
    expect(policy.governing('form-action')).toEqual([null, null]);
    expect(policy.restrictive('form-action')).toBeUndefined();
    expect(policy.declares('report-to')).toBe(true);
    expect(policy.declares('frame-ancestors')).toBe(false);
  });

  it('enforces meta tag policies alongside the headers, without the directives meta ignores', () => {
    const withMeta = (
      headers: string[],
      ...metaCsp: string[]
    ): ReturnType<typeof readPagePolicy> => {
      const documentHeaders = makeDocumentHeaders(
        headers.map((value) => makeHeader('Content-Security-Policy', value))
      );
      const page = makeCheckoutPage({ metaCsp });
      return readPagePolicy(
        makeScanPayload({ pageUrl: 'https://merchant.example/checkout', page, documentHeaders })
      );
    };

    const metaOnly = withMeta(
      [],
      "connect-src 'self'; frame-ancestors 'none'; report-to csp; sandbox; report-uri /r"
    );
    if (metaOnly.status !== 'enforced') throw new Error('Expected an enforced policy');
    expect(metaOnly.delivery).toBe('meta');
    expect(metaOnly.allows('connect-src', 'https://checkoutshopper-live.adyen.com/v1/')).toBe(
      false
    );
    for (const ignored of ['frame-ancestors', 'report-to', 'sandbox', 'report-uri']) {
      expect(metaOnly.declares(ignored)).toBe(false);
    }

    const both = withMeta(['connect-src *'], "connect-src 'self'");
    if (both.status !== 'enforced') throw new Error('Expected an enforced policy');
    expect(both.delivery).toBe('header');
    expect(both.allows('connect-src', 'https://checkoutshopper-live.adyen.com/v1/')).toBe(false);

    expect(withMeta([], "frame-ancestors 'none'")).toEqual({ status: 'absent' });
    const metaPage = makeCheckoutPage({ metaCsp: ["script-src 'self'"] });
    const unavailable = makeScanPayload({
      page: metaPage,
      documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
    });
    expect(readPagePolicy(unavailable)).toEqual({ status: 'unavailable' });
  });

  it("compares a meta tag policy's nonce exactly even when the headers were refetched", () => {
    const script = { src: 'https://checkoutshopper-live.cdn.adyen.com/x.js', nonce: 'page' };
    const policy = readPagePolicy(
      makeScanPayload({
        page: makeCheckoutPage({ metaCsp: ["script-src 'nonce-other'"] }),
        documentHeaders: {
          status: 'observed',
          url: 'https://example.com/checkout',
          source: 'fetched',
          headers: [makeHeader('Content-Security-Policy', "script-src 'nonce-refetched'")],
        },
      })
    );
    if (policy.status !== 'enforced') throw new Error('Expected an enforced policy');

    expect(policy.scriptAllowance(script)).toBe('blocked');
    expect(policy.scriptAllowance({ ...script, nonce: 'other' })).toBe('unverified-nonce');
  });
});
