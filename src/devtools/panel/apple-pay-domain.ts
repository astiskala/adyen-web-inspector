/**
An on-demand HTTPS check from Chrome, not a domain verification from Apple's network.
*/

const ASSOCIATION_PATH = '/.well-known/apple-developer-merchantid-domain-association';
const ADYEN_REFERENCE = `https://eu.adyen.link${ASSOCIATION_PATH}`;
const MAX_FILE_BYTES = 64 * 1024;
const TIMEOUT_MS = 5000;
const HOSTNAME = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z](?:[a-z\d-]{0,61}[a-z\d])?$/;
const LOCAL_SUFFIX = /\.(?:arpa|example|internal|invalid|lan|local|localhost|onion|test)$/;

type Certificate = 'adyen' | 'own';
type FileProbe =
  | { readonly status: 'redirected' | 'unavailable' | 'too-large' }
  | { readonly status: 'http'; readonly code: number }
  | { readonly status: 'read'; readonly bytes: Uint8Array; readonly contentType: string };

interface DomainDiagnostic {
  readonly status: 'pass' | 'fail' | 'inconclusive';
  readonly message: string;
}

function outcome(status: DomainDiagnostic['status'], message: string): DomainDiagnostic {
  return { status, message };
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

async function probe(url: string): Promise<FileProbe> {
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

async function compareWithAdyen(bytes: Uint8Array): Promise<DomainDiagnostic> {
  const reference = await probe(ADYEN_REFERENCE);
  if (
    reference.status !== 'read' ||
    !isPlainText(reference.contentType) ||
    reference.bytes.length === 0
  ) {
    return outcome(
      'inconclusive',
      'Chrome read your file but could not verify the Adyen reference. Try again later.'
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
Checks the exact hostname and certificate route chosen in the panel, without following redirects.
*/
export async function checkApplePayDomain(
  input: string,
  certificate: Certificate
): Promise<DomainDiagnostic> {
  const hostname = input.trim().toLowerCase();
  if (hostname.length > 253 || !HOSTNAME.test(hostname) || LOCAL_SUFFIX.test(hostname)) {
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
    ? compareWithAdyen(file.bytes)
    : outcome('fail', 'Adyen requires Content-Type: text/plain for this file.');
}
