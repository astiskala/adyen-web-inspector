import { afterEach, expect, it, vi, type Mock } from 'vitest';
import { checkApplePayDomain } from '../../../src/devtools/panel/apple-pay-domain';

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

it('does not mistake a hosted login page for a merchant association file', async () => {
  stubFetch(new Response('<html>', { headers: { 'content-type': 'text/html' } }));
  expect(await checkApplePayDomain(HOST, 'own')).toMatchObject({
    status: 'fail',
    message: expect.stringContaining('HTML') as unknown,
  });
});
