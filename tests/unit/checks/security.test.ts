import { describe, it, expect } from 'vitest';
import { SECURITY_CHECKS } from '../../../src/background/checks/security';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeHeader,
  makeCheckoutPage,
  makeAdyenMetadata,
  makeRequest,
  makeCapturedCheckoutConfig,
  makeDocumentHeaders,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';
import { requireCheck } from './requireCheck';

const apiKeyExposed = requireCheck(SECURITY_CHECKS, 'security-api-key-exposed');
const securityHttps = requireCheck(SECURITY_CHECKS, 'security-https');
const sriScript = requireCheck(SECURITY_CHECKS, 'security-sri-script');
const sriCss = requireCheck(SECURITY_CHECKS, 'security-sri-css');
const referrerPolicy = requireCheck(SECURITY_CHECKS, 'security-referrer-policy');
const xContentType = requireCheck(SECURITY_CHECKS, 'security-x-content-type');

function referrerPolicyOf(...values: string[]): string {
  const headers = values.map((value) => makeHeader('Referrer-Policy', value));
  return referrerPolicy.run(makeScanPayload({ documentHeaders: makeDocumentHeaders(headers) }))
    .severity;
}
const xssProtection = requireCheck(SECURITY_CHECKS, 'security-xss-protection');
const hsts = requireCheck(SECURITY_CHECKS, 'security-hsts');
const iframeReferrerPolicy = requireCheck(SECURITY_CHECKS, 'security-iframe-referrerpolicy');

describe('Security Checks', () => {
  describe('HTTPS', () => {
    it('passes when live env is served over https', () => {
      const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live' });
      const result = securityHttps.run(payload);
      expect(result.severity).toBe('pass');
      expect(result.category).toBe('security');
    });

    it('fails when live env is served over http', () => {
      const page = makeCheckoutPage({
        pageProtocol: 'http:',
        pageUrl: 'http://example.com',
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ clientKey: 'live_XXXX', environment: 'live' }),
        },
        adyenMetadata: makeAdyenMetadata(),
      });
      expect(securityHttps.run(makeScanPayload({ page })).severity).toBe('fail');
    });

    it('fails when India live environment is served over http', () => {
      const page = makeCheckoutPage({
        pageProtocol: 'http:',
        observedConfig: {
          captured: makeCapturedCheckoutConfig({
            environment: 'live-in',
            clientKey: 'live_XXXX',
          }),
        },
      });
      expect(securityHttps.run(makeScanPayload({ page })).severity).toBe('fail');
    });

    it('passes when India live environment is served over https', () => {
      const payload = makeAdyenPayload({}, { environment: 'live-in', clientKey: 'live_XXXX' });
      expect(securityHttps.run(payload).severity).toBe('pass');
    });

    it('skips when test environment', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({ pageProtocol: 'http:', pageUrl: 'http://example.com' }),
      });
      expect(securityHttps.run(payload).severity).toBe('skip');
    });

    it('skips when only live CDN traffic (no config env signal)', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({ pageProtocol: 'http:', pageUrl: 'http://example.com' }),
        capturedRequests: [
          makeRequest(
            'https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/sdk/6.31.0/adyen.js'
          ),
        ],
      });
      expect(securityHttps.run(payload).severity).toBe('skip');
    });
  });

  describe('SRI Scripts', () => {
    it('returns skip when no Adyen scripts are present', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          scripts: [{ src: 'https://example.com/app.js' }],
        }),
      });
      expect(sriScript.run(payload).severity).toBe('skip');
    });

    it('returns pass when Adyen CDN script has SRI attributes', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          scripts: [
            {
              src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js',
              integrity: 'sha384-ABC',
              crossorigin: 'anonymous',
            },
          ],
        }),
      });
      expect(sriScript.run(payload).severity).toBe('pass');
    });

    it('accepts SRI on the CDN script path documented for v6 integrations', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          scripts: [
            {
              src: 'https://checkoutshopper-test.cdn.adyen.com/sdk/6.31.0/adyen.js',
              integrity: 'sha384-ABC',
              crossorigin: 'anonymous',
            },
          ],
        }),
      });
      expect(sriScript.run(payload).severity).toBe('pass');
    });

    it('does not trust a non-Adyen host with a matching SDK path', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          scripts: [
            { src: 'https://checkoutshopper-test.cdn.adyen.com.example.org/sdk/6.31.0/adyen.js' },
          ],
        }),
      });
      expect(sriScript.run(payload).severity).toBe('skip');
    });

    it('returns fail when Adyen CDN script is missing SRI', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          scripts: [
            { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
          ],
        }),
      });
      const result = sriScript.run(payload);
      expect(result.severity).toBe('fail');
      expect(result.detail).toContain('Without SRI');
    });

    it('returns warn when Adyen CDN stylesheet is missing SRI', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          links: [
            {
              rel: 'stylesheet',
              href: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.css',
            },
          ],
        }),
      });
      const result = sriCss.run(payload);
      expect(result.severity).toBe('warn');
      expect(result.detail).toContain('Without SRI');
    });
  });

  describe('SRI CSS', () => {
    it('returns skip when no Adyen stylesheets are present', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          links: [{ rel: 'stylesheet', href: 'https://example.com/app.css' }],
        }),
      });
      expect(sriCss.run(payload).severity).toBe('skip');
    });

    it('returns pass when Adyen CDN stylesheet has SRI attributes', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          links: [
            {
              rel: 'stylesheet',
              href: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.css',
              integrity: 'sha384-ABC',
              crossorigin: 'anonymous',
            },
          ],
        }),
      });
      expect(sriCss.run(payload).severity).toBe('pass');
    });
  });

  describe('Referrer-Policy', () => {
    it('passes when strict policy is set', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([
          makeHeader('referrer-policy', 'strict-origin-when-cross-origin'),
        ]),
      });
      expect(referrerPolicy.run(payload).severity).toBe('pass');
    });

    it('returns notice when header is missing', () => {
      const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
      const result = referrerPolicy.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('referrer policy');
    });

    it('applies the last valid token across a Referrer-Policy sent twice', () => {
      expect(referrerPolicyOf('unsafe-url', 'strict-origin')).toBe('pass');
      expect(referrerPolicyOf('no-referrer', 'unsafe-url')).toBe('notice');
    });

    it('passes when same-origin is set', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('Referrer-Policy', 'same-origin')]),
      });
      expect(referrerPolicy.run(payload).severity).toBe('pass');
    });
  });

  describe('X-Content-Type-Options', () => {
    it('passes when nosniff is set', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-content-type-options', 'nosniff')]),
      });
      expect(xContentType.run(payload).severity).toBe('pass');
    });

    it.each([
      ['nosniff, nosniff', 'pass'],
      ['NoSniff , other', 'pass'],
      ['other, nosniff', 'notice'],
    ])('reads only the first value of a repeated %j, as Chromium does', (value, severity) => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-content-type-options', value)]),
      });
      expect(xContentType.run(payload).severity).toBe(severity);
    });

    it('reads a header sent twice like the combined value', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([
          makeHeader('X-Content-Type-Options', 'nosniff'),
          makeHeader('x-content-type-options', 'nosniff'),
        ]),
      });
      expect(xContentType.run(payload).severity).toBe('pass');
    });

    it('returns notice with impact detail when nosniff is missing', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([]),
      });
      const result = xContentType.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('MIME-sniff');
    });
  });

  describe('HSTS', () => {
    it('skips on non-live environment', () => {
      const payload = makeScanPayload(); // default is test
      expect(hsts.run(payload).severity).toBe('skip');
    });

    it('returns notice with impact detail when missing on live', () => {
      const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live' });
      const result = hsts.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('downgraded to HTTP');
    });

    it('passes when present on live', () => {
      const payload = makeAdyenPayload(
        {},
        { clientKey: 'live_XXXX', environment: 'live' },
        {
          documentHeaders: makeDocumentHeaders([
            makeHeader('strict-transport-security', 'max-age=31536000'),
          ]),
        }
      );
      expect(hsts.run(payload).severity).toBe('pass');
    });

    it('returns notice when missing on India live', () => {
      const payload = makeAdyenPayload({}, { clientKey: 'live_XXXX', environment: 'live-in' });
      expect(hsts.run(payload).severity).toBe('notice');
    });

    it('passes when present on India live', () => {
      const payload = makeAdyenPayload(
        {},
        { clientKey: 'live_XXXX', environment: 'live-in' },
        {
          documentHeaders: makeDocumentHeaders([
            makeHeader('strict-transport-security', 'max-age=31536000'),
          ]),
        }
      );
      expect(hsts.run(payload).severity).toBe('pass');
    });
  });

  describe('X-XSS-Protection', () => {
    it('passes when header is disabled', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-xss-protection', '0')]),
      });
      expect(xssProtection.run(payload).severity).toBe('pass');
    });

    it('returns notice when header is enabled', () => {
      const payload = makeScanPayload({
        documentHeaders: makeDocumentHeaders([makeHeader('x-xss-protection', '1; mode=block')]),
      });
      const result = xssProtection.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('Legacy X-XSS-Protection');
    });
  });

  describe('Iframe referrerpolicy', () => {
    it('returns info when no Adyen iframes are present', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          iframes: [{ src: 'https://example.com/embedded-content' }],
        }),
      });
      expect(iframeReferrerPolicy.run(payload).severity).toBe('info');
    });

    it('passes when all Adyen iframes have referrerpolicy', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          iframes: [
            {
              src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/iframe.html',
              referrerpolicy: 'origin',
            },
            {
              src: 'https://checkout-live.adyenpayments.com/checkout',
              referrerpolicy: 'strict-origin-when-cross-origin',
            },
          ],
        }),
      });
      expect(iframeReferrerPolicy.run(payload).severity).toBe('pass');
    });

    it('returns info when an Adyen iframe is missing referrerpolicy', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          iframes: [
            {
              src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/iframe.html',
            },
          ],
        }),
      });
      const result = iframeReferrerPolicy.run(payload);
      expect(result.severity).toBe('info');
      expect(result.title).toContain('missing referrerpolicy');
    });
  });

  describe('API Key Exposed', () => {
    it('passes when no API key is detected', () => {
      const payload = makeScanPayload();
      const result = apiKeyExposed.run(payload);
      expect(result.severity).toBe('pass');
      expect(result.category).toBe('security');
    });

    it('fails when API key is detected in frontend code', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({ apiKeyDetected: true }),
      });
      const result = apiKeyExposed.run(payload);
      expect(result.severity).toBe('fail');
      expect(result.title).toContain('API key detected');
      expect(result.detail).toContain('credential leak');
      expect(result.remediation).toContain('Remove the API key');
      expect(result.docsUrl).toBe('https://docs.adyen.com/development-resources/api-credentials');
    });

    it('passes when apiKeyDetected is undefined', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage(),
      });
      expect(apiKeyExposed.run(payload).severity).toBe('pass');
    });

    it('passes when apiKeyDetected is false', () => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({ apiKeyDetected: false }),
      });
      expect(apiKeyExposed.run(payload).severity).toBe('pass');
    });
  });
});

describe('response header edge cases', () => {
  it.each([
    ['an empty Referrer-Policy as not set', '', 'Referrer-Policy header is not set.'],
    [
      'a permissive Referrer-Policy by value',
      'unsafe-url',
      'Referrer-Policy is "unsafe-url". Consider using the recommended value.',
    ],
    [
      'a fallback list whose last understood token is permissive',
      'strict-origin-when-cross-origin, unsafe-url',
      'Referrer-Policy is "strict-origin-when-cross-origin, unsafe-url". Consider using the recommended value.',
    ],
  ])('reports %s', (_label, value, title) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('referrer-policy', value)]),
    });

    expect(referrerPolicy.run(payload)).toMatchObject({ severity: 'notice', title });
  });

  it.each([
    'Strict-Origin-When-Cross-Origin',
    'strict-origin',
    'unsafe-url, no-referrer',
    'no-referrer, future-policy',
  ])('accepts the Referrer-Policy %j the browser applies as strict', (value) => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([makeHeader('referrer-policy', value)]),
    });

    expect(referrerPolicy.run(payload).severity).toBe('pass');
  });

  it('skips HSTS on live when the document headers are unavailable', () => {
    const payload = makeAdyenPayload(
      {},
      { clientKey: 'live_XXXX', environment: 'live' },
      { documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }
    );

    expect(hsts.run(payload).severity).toBe('skip');
  });
});
