import { afterEach, expect, it, vi, type Mock } from 'vitest';
import {
  checkApplePayDomain,
  requiresApplePayDomainFile,
  readApplePayDomain,
  suggestApplePayDomain,
} from '../../../src/shared/apple-pay-domain';
import type { CheckoutConfig, FileProbe, ScanPayload } from '../../../src/shared/types';
import {
  makeCapturedConfig,
  makeCheckoutPage,
  makeScanPayload,
} from '../../fixtures/makeScanPayload';

const PATH = '/.well-known/apple-developer-merchantid-domain-association';
const MERCHANT = `https://shop.example.com${PATH}`;
const REFERENCE = `https://eu.adyen.link${PATH}`;
const HOST = 'shop.example.com';

function stubFetch(...responses: (Response | Error)[]): Mock<typeof globalThis.fetch> {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  'https://shop.example.com',
  'shop.example.com:8443',
  'shop.example.com/foo',
  '127.0.0.1',
  'shop.local',
  'a'.repeat(254),
])('refuses non-public or non-hostname input %s without a request', async (value) => {
  const fetch = stubFetch();
  expect(await checkApplePayDomain(value, 'adyen')).toMatchObject({ status: 'inconclusive' });
  expect(fetch).not.toHaveBeenCalled();
});

it('checks exact HTTPS URLs in order, without credentials, referrers, redirects, or cache', async () => {
  const fetch = stubFetch(
    new Response('reference\n', { headers: { 'Content-Type': 'Text/Plain; charset=utf-8' } }),
    new Response('reference\n')
  );
  expect(await checkApplePayDomain(' Shop.Example.Com ', 'adyen')).toMatchObject({
    status: 'pass',
  });
  const options = {
    credentials: 'omit',
    redirect: 'manual',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: expect.any(AbortSignal) as unknown,
  };
  expect(fetch).toHaveBeenNthCalledWith(1, MERCHANT, options);
  expect(fetch).toHaveBeenNthCalledWith(2, REFERENCE, options);
});

it.each([
  ['reference\r\n', 'Windows (CRLF)'],
  ['referencE\n', 'does not match'],
])('explains why the exact file bytes %j do not match', async (body, detail) => {
  stubFetch(new Response(body), new Response('reference\n'));
  expect(await checkApplePayDomain(HOST, 'adyen')).toMatchObject({
    status: 'fail',
    message: expect.stringContaining(detail) as unknown,
  });
});

it.each([401, 403, 404, 429, 503])(
  'only treats definitive HTTP errors as a failed file check (%s)',
  async (status) => {
    const fetch = stubFetch(new Response('not the file', { status }));
    expect(await checkApplePayDomain(HOST, 'adyen')).toMatchObject({
      status: status >= 429 ? 'inconclusive' : 'fail',
      message: expect.stringContaining(`HTTP ${status}`) as unknown,
    });
    expect(fetch).toHaveBeenCalledOnce();
  }
);

it('detects a manual redirect without requesting the target or the reference', async () => {
  const response = new Response();
  Object.defineProperty(response, 'type', { value: 'opaqueredirect' });
  const fetch = stubFetch(response);
  expect(await checkApplePayDomain(HOST, 'adyen')).toMatchObject({
    status: 'fail',
    message: expect.stringContaining('redirected') as unknown,
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([
  [new Response(null), 'empty', 'fail'],
  [new Response('<html>', { headers: { 'content-type': 'text/html' } }), 'text/plain', 'fail'],
  [new Response(new Uint8Array(65_537)), '64 KiB', 'inconclusive'],
  [new Error('unreachable'), 'could not read', 'inconclusive'],
])(
  'reports problems reading the association file before trying the reference',
  async (response, detail, status) => {
    const fetch = stubFetch(response);
    expect(await checkApplePayDomain(HOST, 'adyen')).toMatchObject({
      status,
      message: expect.stringContaining(detail) as unknown,
    });
    expect(fetch).toHaveBeenCalledOnce();
  }
);

it.each([
  new Response(null),
  new Response('not a reference', { headers: { 'content-type': 'text/html' } }),
  new Response('not found', { status: 404 }),
])('cannot compare against an unavailable or invalid Adyen reference', async (reference) => {
  stubFetch(new Response('merchant\n'), reference);
  expect(await checkApplePayDomain(HOST, 'adyen')).toMatchObject({
    status: 'inconclusive',
    message: expect.stringContaining('Adyen reference') as unknown,
  });
});

it('uses Apple’s .txt path for a merchant certificate without contacting Adyen', async () => {
  const fetch = stubFetch(new Response('a file for this merchant'));
  expect(await checkApplePayDomain(HOST, 'own')).toMatchObject({ status: 'pass' });
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0]?.[0]).toBe(`${MERCHANT}.txt`);
});

it('suggests the domainName option, then Apple Pay frames, then the scanned page, once each', () => {
  const captured = makeCapturedConfig({
    applePayDomainName: ' Pay.Example.com ',
    applePayValidatesMerchant: true,
  });
  const page = makeCheckoutPage({
    observedConfig: { captured },
    walletFrames: [
      { methods: ['googlepay'], hostname: 'google.example.com', embedded: true },
      { methods: ['applepay'], hostname: 'frame.example.com', embedded: true },
      { methods: ['applepay', 'googlepay'], hostname: 'www.example.com', embedded: false },
      { methods: ['applepay'], hostname: '', embedded: true },
    ],
  });
  const payload = makeScanPayload({ pageUrl: 'https://www.example.com/checkout', page });
  expect(suggestApplePayDomain(payload)).toEqual({
    candidates: [
      { hostname: 'pay.example.com', basis: 'the Apple Pay domainName option' },
      { hostname: 'frame.example.com', basis: 'the checkout iframe that runs Apple Pay' },
      { hostname: 'www.example.com', basis: 'the page that runs Apple Pay' },
    ],
    certificate: 'own',
  });
});

it('falls back to the scanned page, and suggests nothing the check would refuse', () => {
  expect(suggestApplePayDomain(makeScanPayload())).toEqual({
    candidates: [{ hostname: 'example.com', basis: 'the scanned checkout page' }],
    certificate: '',
  });
  const nothing = { candidates: [], certificate: '' };
  expect(suggestApplePayDomain(makeScanPayload({ pageUrl: 'http://localhost:4321/' }))).toEqual(
    nothing
  );
  expect(suggestApplePayDomain(makeScanPayload({ pageUrl: '' }))).toEqual(nothing);
  expect(suggestApplePayDomain(null)).toEqual(nothing);
});

const ENCODER = new TextEncoder();
const MISSING: FileProbe = { status: 'http', code: 404 };

function served(text: string): FileProbe {
  return { status: 'read', bytes: ENCODER.encode(text), contentType: 'text/plain' };
}

function serve(
  files: Readonly<Record<string, FileProbe>>
): Mock<(url: string) => Promise<FileProbe>> {
  return vi.fn(async (url: string) => files[url] ?? MISSING);
}

/**
A scan that observed Apple Pay in the top page of shop.example.com.
*/
function applePayScan(options: CheckoutConfig = {}, hostname = HOST): ScanPayload {
  return makeScanPayload({
    pageUrl: `https://${hostname}/checkout`,
    page: makeCheckoutPage({
      observedConfig: { captured: makeCapturedConfig(options) },
      walletFrames: [{ methods: ['applepay'], hostname, embedded: false }],
    }),
  });
}

it('requests no file without Apple Pay, a need for the file, or a public hostname', async () => {
  const probe = serve({});
  await expect(readApplePayDomain(makeScanPayload(), 'live', probe)).resolves.toBeNull();
  await expect(readApplePayDomain(applePayScan(), 'test', probe)).resolves.toBeNull();
  await expect(readApplePayDomain(applePayScan(), null, probe)).resolves.toBeNull();
  await expect(
    readApplePayDomain(applePayScan({}, 'localhost'), 'live', probe)
  ).resolves.toBeNull();
  expect(probe).not.toHaveBeenCalled();
});

it('needs the file on live, and everywhere once Apple Pay validates the merchant itself', () => {
  const own = applePayScan({ applePayValidatesMerchant: true });
  expect(requiresApplePayDomainFile(applePayScan(), 'live')).toBe(true);
  expect(requiresApplePayDomainFile(applePayScan(), 'live-in')).toBe(true);
  expect(requiresApplePayDomainFile(applePayScan(), 'test')).toBe(false);
  expect(requiresApplePayDomainFile(applePayScan(), null)).toBe(false);
  expect(requiresApplePayDomainFile(own, 'test')).toBe(true);
});

it('checks Adyen’s file on the hostname of the frame that runs Apple Pay', async () => {
  const probe = serve({ [MERCHANT]: served('reference\n'), [REFERENCE]: served('reference\n') });
  await expect(readApplePayDomain(applePayScan(), 'live', probe)).resolves.toEqual({
    hostname: HOST,
    basis: 'the page that runs Apple Pay',
    certificate: 'adyen',
    status: 'pass',
    message: 'Chrome read the association file and its bytes match the Adyen reference.',
  });
  expect(probe.mock.calls).toEqual([[MERCHANT], [REFERENCE]]);
});

it('counts the merchant’s own file when Adyen’s is not served and the certificate is unknown', async () => {
  const probe = serve({ [`${MERCHANT}.txt`]: served('merchant file') });
  await expect(readApplePayDomain(applePayScan(), 'live', probe)).resolves.toMatchObject({
    certificate: 'own',
    status: 'pass',
  });
  expect(probe.mock.calls).toEqual([[MERCHANT], [`${MERCHANT}.txt`]]);
});

it('reports the failed check of Adyen’s file when neither file is served', async () => {
  const probe = serve({});
  await expect(readApplePayDomain(applePayScan(), 'live', probe)).resolves.toMatchObject({
    certificate: 'adyen',
    status: 'fail',
    message: expect.stringContaining('HTTP 404') as unknown,
  });
  expect(probe).toHaveBeenCalledTimes(2);
});

it('does not try the merchant’s own file after an inconclusive check', async () => {
  const probe = serve({ [MERCHANT]: { status: 'unavailable' } });
  await expect(readApplePayDomain(applePayScan(), 'live', probe)).resolves.toMatchObject({
    certificate: 'adyen',
    status: 'inconclusive',
  });
  expect(probe).toHaveBeenCalledOnce();
});

it('checks only the merchant’s own file on the domainName option when Apple Pay validates the merchant', async () => {
  const probe = serve({});
  const scan = applePayScan({
    applePayDomainName: 'pay.example.com',
    applePayValidatesMerchant: true,
  });
  await expect(readApplePayDomain(scan, 'test', probe)).resolves.toMatchObject({
    hostname: 'pay.example.com',
    basis: 'the Apple Pay domainName option',
    certificate: 'own',
    status: 'fail',
  });
  expect(probe.mock.calls).toEqual([[`https://pay.example.com${PATH}.txt`]]);
});

it('does not mistake a hosted login page for a merchant association file', async () => {
  stubFetch(new Response('<html>', { headers: { 'content-type': 'text/html' } }));
  expect(await checkApplePayDomain(HOST, 'own')).toMatchObject({
    status: 'fail',
    message: expect.stringContaining('HTML') as unknown,
  });
});
