import { defineCheck } from '../../define-check.js';

export const securityApiKeyExposed = defineCheck({
  id: 'security-api-key-exposed',
  category: 'security',
  description: [
    'Fails when page extraction finds a possible server-side Adyen API key in inline scripts or in what the config interceptor captured; external script files are not scanned. This is distinct from an Adyen client key, which is meant for the browser. A pass does not prove that no secret is present in the integration.',
  ],
  outcomes: { pass: true, fail: true },
  run: (payload, { pass, fail }) =>
    payload.page.apiKeyDetected === true
      ? fail({
          title: 'API key detected in frontend code.',
          detail:
            'An Adyen API key was found in client-side code. API keys are server-side credentials and must never be exposed in the browser. Even though CORS prevents direct use from the frontend, an exposed key is a credential leak.',
          remediation:
            'Remove the API key from all frontend code. Use a client key for frontend authentication. API keys must only be used in server-to-server calls.',
          docsUrl: 'https://docs.adyen.com/development-resources/api-credentials',
        })
      : pass(
          'No Adyen API key pattern found in inline scripts or captured checkout configuration.',
          'External script files are not scanned, so this does not prove that no secret is present in the integration.'
        ),
});
