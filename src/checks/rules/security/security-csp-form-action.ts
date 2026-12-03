import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import { PCI_EXTERNAL_SOURCES_DOCS_URL, skipUnenforced } from './shared.js';

export const securityCspFormAction = defineCheck({
  id: 'security-csp-form-action',
  category: 'security',
  description: [
    'Warns at high impact if an enforced `form-action` restricts HTTPS destinations used for 3D Secure or POST redirects. With no `form-action` there is no restriction from this directive: it does not inherit `default-src`. Skips without a known enforced policy.',
  ],
  outcomes: { pass: true, warn: { impact: 'high', certainty: 'confirmed' }, skip: true },
  run: (payload, context) => {
    const { pass, warn } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') {
      return skipUnenforced(policy, 'CSP form-action check skipped.', context);
    }

    if (policy.restrictive('form-action') !== undefined) {
      return warn({
        title: 'CSP form-action can block 3D Secure and redirect payment forms.',
        detail:
          'Adyen Web posts hidden forms to issuer and payment method URLs for 3D Secure authentication and POST redirects. A form-action that does not allow HTTPS destinations blocks these submissions. form-action does not fall back to default-src.',
        remediation: 'Set form-action to allow HTTPS destinations. Adyen recommends form-action *.',
        docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
      });
    }
    return pass(
      policy.governing('form-action').every((governing) => governing === null)
        ? 'CSP does not restrict form-action.'
        : 'CSP form-action allows 3D Secure and redirect form submissions.'
    );
  },
});
