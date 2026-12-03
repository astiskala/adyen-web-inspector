import { defineCheck } from '../../define-check.js';
import { isLiveEnvironment } from './shared.js';

export const securityHttps = defineCheck({
  id: 'security-https',
  category: 'security',
  description: [
    "Fails when the document running live checkout does not use HTTPS. Skips when the environment is test or unknown. This check does not test the security of every ancestor frame; the wallet context checks use the browser's secure-context verdict.",
  ],
  outcomes: { pass: true, fail: true, skip: true },
  run: (payload, { attributes, pass, fail, skip }) => {
    if (!isLiveEnvironment(attributes)) {
      return skip('HTTPS check skipped.', 'Not required for test environment.');
    }

    const { pageProtocol } = payload.page;
    return pageProtocol === 'https:'
      ? pass('Live environment served over HTTPS.')
      : fail({
          title: 'Live environment must be served over HTTPS.',
          observed: `Page protocol "${pageProtocol}"`,
          detail: 'Payment pages on live environments must use HTTPS.',
          remediation:
            'Configure TLS/SSL on your server and redirect all HTTP requests to HTTPS before the checkout page loads. Serving a live payment form over plain HTTP exposes card data and session tokens to network interception.',
          docsUrl: 'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/',
        });
  },
});
