import { readAdyenEndpoint } from '../../../shared/adyen-endpoint.js';
import { defineCheck } from '../../define-check.js';

const REJECTED_STATUS_CODES = new Set([401, 403]);

/**
Checkoutshopper and analytics endpoints authenticate the browser with the client key.
*/
function isClientKeyAuthenticated(url: string): boolean {
  const role = readAdyenEndpoint(url)?.role;
  return role === 'checkoutshopper' || role === 'analytics';
}

// Paths and query strings can contain the client key, so only the origin is reported.
function describeRejectedRequests(
  requests: readonly { url: string; statusCode: number }[]
): string {
  const descriptions = new Set(
    requests.map(({ url, statusCode }) => `HTTP ${statusCode} from ${new URL(url).origin}`)
  );
  return [...descriptions].join(', ');
}

export const authClientKeyRejected = defineCheck({
  id: 'auth-client-key-rejected',
  category: 'auth',
  description: [
    'Fails if an observed Adyen client-key-authenticated request returns HTTP 401 or 403. An invalid key, wrong environment, or missing allowed origin can cause this. If the scan has no status for an applicable request, it skips rather than assuming success.',
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (payload, { pass, fail, skip }) => {
    const responses = payload.capturedRequests.filter(
      (request) => request.statusCode > 0 && isClientKeyAuthenticated(request.url)
    );
    if (responses.length === 0) {
      return skip(
        'Client key authorization check skipped.',
        'No HTTP status codes from Adyen client-side endpoints were observed.'
      );
    }

    const rejected = responses.filter((request) => REJECTED_STATUS_CODES.has(request.statusCode));
    return rejected.length === 0
      ? pass('Adyen accepted the captured client-side requests.')
      : fail({
          title: 'Adyen rejected client-side requests from this page.',
          detail: `Observed ${describeRejectedRequests(rejected)}. A 401 or 403 from these endpoints usually means the client key is not valid for this environment or this page origin is not an allowed origin for the key. Adyen Web then cannot load card fields or complete Sessions requests.`,
          remediation:
            'Check that the client key belongs to the same environment as your checkout configuration, and add this page origin to the allowed origins of the API credential that owns the client key.',
          docsUrl:
            'https://docs.adyen.com/development-resources/client-side-authentication/#allowed-origins',
        });
  },
});
