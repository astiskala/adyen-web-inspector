import { COMMON_DETAILS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import { PCI_EXTERNAL_SOURCES_DOCS_URL, skipUnenforced } from './shared.js';

export const securityCspFrameSource = defineCheck({
  id: 'security-csp-frame-src',
  category: 'security',
  description: [
    'Warns if any enforced policy would restrict arbitrary HTTPS issuer iframes required for 3DS. Also warns if neither `frame-src` nor `child-src` is declared, even if the fallback allows those frames. Skips without a known enforced policy.',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, context) => {
    const { warn, pass } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') {
      return skipUnenforced(policy, 'CSP frame-src check skipped.', context);
    }

    const restrictive = policy.restrictive('frame-src');
    if (restrictive !== undefined) {
      return warn({
        title: 'CSP frame-src may be too restrictive for 3DS issuer iframes.',
        detail:
          restrictive.directive === 'default-src'
            ? `No frame-src or child-src is set, so iframes inherit a default-src that does not allow HTTPS issuer pages. This can block issuer challenge frames and break 3DS authentication. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`
            : `Overly restrictive frame-src rules can block issuer challenge frames and break 3DS authentication. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
        remediation:
          'Set frame-src to allow HTTPS iframe sources. Adyen recommends frame-src * because issuer 3DS domains cannot be listed in advance.',
        docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
      });
    }

    return policy
      .governing('frame-src')
      .some((governing) => governing === null || governing.directive === 'default-src')
      ? warn({
          title: 'CSP frame-src/child-src is not explicitly set.',
          detail: `Without an explicit frame-src policy, iframes follow default-src (or are unrestricted), which Adyen describes as functional but not stable for 3DS issuer iframes. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
          remediation:
            'Add an explicit frame-src directive to your Content-Security-Policy. Adyen recommends frame-src * so issuer 3DS iframes can load.',
          docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
        })
      : pass('CSP frame-src is compatible with Adyen 3DS iframe guidance.');
  },
});
