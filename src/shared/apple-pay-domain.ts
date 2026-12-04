/**
Apple Pay domain association — an HTTPS check from Chrome of the file Apple reads to verify a
domain, not a domain verification from Apple's network. The Scan checks the hostname its
evidence suggests through the browser port, and the Wallets tab of the DevTools panel checks
the hostname the user enters; both read a file with the same probe and the same diagnosis.
*/

import { readCheckoutField } from './scan-evidence.js';
import type {
  AdyenEnvironment,
  ApplePayCertificate,
  ApplePayDomainEvidence,
  FileProbe,
  ScanPayload,
} from './types.js';

const ASSOCIATION_PATH = '/.well-known/apple-developer-merchantid-domain-association';
const ADYEN_REFERENCE = `https://eu.adyen.link${ASSOCIATION_PATH}`;
const MAX_FILE_BYTES = 64 * 1024;
const TIMEOUT_MS = 5000;
const HOSTNAME = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z](?:[a-z\d-]{0,61}[a-z\d])?$/;
const LOCAL_SUFFIX = /\.(?:arpa|example|internal|invalid|lan|local|localhost|onion|test)$/;

type DomainDiagnostic = Pick<ApplePayDomainEvidence, 'status' | 'message'>;
type ProbeFile = (url: string) => Promise<FileProbe>;
/**
The part of a scan the hostname is guessed from.
*/
type ScannedPage = Pick<ScanPayload, 'page' | 'pageUrl'>;

function outcome(status: DomainDiagnostic['status'], message: string): DomainDiagnostic {
  return { status, message };
}

function isPublicHostname(hostname: string): boolean {
  return hostname.length <= 253 && HOSTNAME.test(hostname) && !LOCAL_SUFFIX.test(hostname);
}

interface DomainSuggestion {
  /**
  Hostnames the check accepts, likeliest first, each with the scan evidence it comes from.
  */
  readonly candidates: readonly Pick<ApplePayDomainEvidence, 'hostname' | 'basis'>[];
  /**
  The certificate route the scan shows, or empty when it shows neither.
  */
  readonly certificate: ApplePayCertificate | '';
}

function applePayFrames({ page }: ScannedPage): NonNullable<ScanPayload['page']['walletFrames']> {
  return (page.walletFrames ?? []).filter(({ methods }) => methods.includes('applepay'));
}

/**
Guesses the registered hostname from a scan; registration itself is not visible to a browser.
Likeliest first: Apple Pay's `domainName` option, then the frames where the scan observed Apple
Pay, whose hostname Adyen Web sends by default when it requests the Apple Pay session, then the
scanned checkout page. `onValidateMerchant` shows that the merchant's own certificate validates
the session.
*/
export function suggestApplePayDomain(scan: ScannedPage | null): DomainSuggestion {
  if (scan === null) return { candidates: [], certificate: '' };
  const option = readCheckoutField(scan, 'applePayDomainName');
  const observed = [
    ...(option.state === 'present'
      ? [{ hostname: option.value, basis: 'the Apple Pay domainName option' }]
      : []),
    ...applePayFrames(scan).map(({ hostname, embedded }) => ({
      hostname,
      basis: `the ${embedded ? 'checkout iframe' : 'page'} that runs Apple Pay`,
    })),
    { hostname: URL.parse(scan.pageUrl)?.hostname ?? '', basis: 'the scanned checkout page' },
  ].map(({ hostname, basis }) => ({ hostname: hostname.trim().toLowerCase(), basis }));
  const candidates = observed.filter(
    ({ hostname }, index) =>
      isPublicHostname(hostname) &&
      observed.findIndex((candidate) => candidate.hostname === hostname) === index
  );
  const validatesMerchant = readCheckoutField(scan, 'applePayValidatesMerchant');
  return { candidates, certificate: validatesMerchant.state === 'present' ? 'own' : '' };
}

async function readBoundedBody(response: Response): Promise<Uint8Array | null> {
  const buffer = new Uint8Array(MAX_FILE_BYTES);
  const reader = response.body?.getReader();
  if (reader === undefined) return buffer.subarray(0, 0);
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return buffer.subarray(0, bytes);
    if (bytes + value.length > buffer.length) {
      await reader.cancel();
      return null;
    }
    buffer.set(value, bytes);
    bytes += value.length;
  }
}

/**
Requests a file without credentials, a referrer, the cache, or following a redirect, and reports
what came back; a body over 64 KiB is not read.
*/
export async function probeFile(url: string): Promise<FileProbe> {
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.type === 'opaqueredirect') return { status: 'redirected' };
    if (response.status !== 200) return { status: 'http', code: response.status };
    const bytes = await readBoundedBody(response);
    return bytes === null
      ? { status: 'too-large' }
      : {
          status: 'read',
          bytes,
          contentType: response.headers.get('content-type') ?? '',
        };
  } catch {
    return { status: 'unavailable' };
  }
}

function describeProbeFailure(result: Exclude<FileProbe, { status: 'read' }>): DomainDiagnostic {
  if (result.status === 'http') {
    const { code } = result;
    if (code === 401 || code === 403) {
      return outcome(
        'fail',
        `The server returned HTTP ${code} without credentials. Allow anonymous access to the file.`
      );
    }
    if (code === 429 || code >= 500) {
      return outcome('inconclusive', `The server returned HTTP ${code}. Try again later.`);
    }
    return outcome(
      'fail',
      `Expected HTTP 200 at the exact URL, but the server returned HTTP ${code}.`
    );
  }
  if (result.status === 'redirected') {
    return outcome('fail', 'The file URL redirected. Serve the file directly at the exact URL.');
  }
  return outcome(
    'inconclusive',
    result.status === 'too-large'
      ? 'The file is too large for this check (64 KiB limit).'
      : 'Chrome could not read the file. Check DNS, TLS, network access, and browser site access.'
  );
}

function areBytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function isPlainText(contentType: string): boolean {
  return /^text\/plain\s*(?:;|$)/i.test(contentType);
}

async function compareWithAdyen(bytes: Uint8Array, probe: ProbeFile): Promise<DomainDiagnostic> {
  const reference = await probe(ADYEN_REFERENCE);
  if (
    reference.status !== 'read' ||
    !isPlainText(reference.contentType) ||
    reference.bytes.length === 0
  ) {
    return outcome(
      'inconclusive',
      'Chrome read the file but could not read the Adyen reference to compare it with. Try again later.'
    );
  }
  if (areBytesEqual(bytes, reference.bytes)) {
    return outcome(
      'pass',
      'Chrome read the association file and its bytes match the Adyen reference.'
    );
  }
  const lf = bytes.filter((byte, index) => byte !== 13 || bytes[index + 1] !== 10);
  return outcome(
    'fail',
    areBytesEqual(lf, reference.bytes)
      ? 'The file uses Windows (CRLF) line endings. Upload the unmodified Adyen file.'
      : 'The file does not match the current Adyen reference. Upload the unmodified Adyen file.'
  );
}

/**
Checks the association file of an exact hostname for a certificate route, without following
redirects: Adyen's certificate needs Adyen's file as `text/plain`, and the merchant's own
certificate a `.txt` file that is not an HTML page.
*/
export async function checkApplePayDomain(
  input: string,
  certificate: ApplePayCertificate,
  probe: ProbeFile = probeFile
): Promise<DomainDiagnostic> {
  const hostname = input.trim().toLowerCase();
  if (!isPublicHostname(hostname)) {
    return outcome(
      'inconclusive',
      'Enter a public hostname such as checkout.example.com, without a scheme, port, or path.'
    );
  }

  const path = certificate === 'adyen' ? ASSOCIATION_PATH : `${ASSOCIATION_PATH}.txt`;
  const file = await probe(`https://${hostname}${path}`);
  if (file.status !== 'read') return describeProbeFailure(file);
  if (file.bytes.length === 0) return outcome('fail', 'The association file is empty.');
  if (certificate === 'own') {
    const isHtml = /^text\/html\s*(?:;|$)/i.test(file.contentType);
    return isHtml
      ? outcome('fail', 'The file URL returned an HTML page instead of the association file.')
      : outcome(
          'pass',
          'Chrome read the nonempty .txt file. Verify its contents and your domain status in the Apple Developer portal.'
        );
  }
  return isPlainText(file.contentType)
    ? compareWithAdyen(file.bytes, probe)
    : outcome('fail', 'Adyen requires Content-Type: text/plain for this file.');
}

/**
Whether Apple Pay needs the association file: on live with Adyen's certificate, and in every
environment with the merchant's own, which `onValidateMerchant` shows.
*/
export function requiresApplePayDomainFile(
  scan: Pick<ScanPayload, 'page'>,
  environment: AdyenEnvironment | null
): boolean {
  return (
    environment === 'live' ||
    environment === 'live-in' ||
    readCheckoutField(scan, 'applePayValidatesMerchant').state === 'present'
  );
}

/**
Checks the association file of the likeliest registered hostname where a scan observed Apple
Pay and Apple Pay needs the file, or returns null when it requested nothing: no Apple Pay, no
need for the file, or no public hostname to check. Without `onValidateMerchant` the scan cannot
tell whose certificate applies, so a failed check of Adyen's file is followed by one of the
merchant's own, which counts when it is served.
*/
export async function readApplePayDomain(
  scan: ScannedPage,
  environment: AdyenEnvironment | null,
  probe: ProbeFile
): Promise<ApplePayDomainEvidence | null> {
  const { candidates, certificate } = suggestApplePayDomain(scan);
  const [likeliest] = candidates;
  if (
    likeliest === undefined ||
    applePayFrames(scan).length === 0 ||
    !requiresApplePayDomainFile(scan, environment)
  ) {
    return null;
  }
  const { hostname } = likeliest;
  const route = certificate === 'own' ? 'own' : 'adyen';
  const diagnostic = await checkApplePayDomain(hostname, route, probe);
  if (route === 'adyen' && diagnostic.status === 'fail') {
    const own = await checkApplePayDomain(hostname, 'own', probe);
    if (own.status === 'pass') return { ...likeliest, certificate: 'own', ...own };
  }
  return { ...likeliest, certificate: route, ...diagnostic };
}
