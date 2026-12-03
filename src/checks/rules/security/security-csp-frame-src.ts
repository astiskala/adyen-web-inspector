import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import { PCI_EXTERNAL_SOURCES_DOCS_URL, skipUnenforced } from './shared.js';

export const securityCspFrameSource = defineCheck({
  id: 'security-csp-frame-src',
  category: 'security',
  description: [
    'Warns at high impact if any enforced policy restricts arbitrary HTTPS issuer iframes required for 3D Secure. Gives a low-impact notice if neither `frame-src` nor `child-src` is declared, even if the fallback allows those frames. Skips without a known enforced policy.',
  ],
  outcomes: {
    pass: true,
    notice: 'low',
    warn: { impact: 'high', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, context) => {
    const { warn, notice, pass } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') {
      return skipUnenforced(policy, 'CSP frame-src check skipped.', context);
    }

    const restrictive = policy.restrictive('frame-src');
    if (restrictive !== undefined) {
      return warn({
        title: 'CSP frame-src can be too restrictive for 3D Secure issuer iframes.',
        detail:
          restrictive.directive === 'default-src'
            ? 'No frame-src or child-src is set, so iframes inherit a default-src that does not allow HTTPS issuer pages. This can block issuer challenge frames and break 3D Secure authentication.'
            : 'The enforced frame-src (or child-src) does not allow arbitrary HTTPS issuer pages. This can block issuer challenge frames and break 3D Secure authentication.',
        remediation:
          'Set frame-src to allow HTTPS iframe sources. Adyen recommends frame-src * because issuer 3D Secure domains cannot be listed in advance.',
        docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
      });
    }

    return policy
      .governing('frame-src')
      .some((governing) => governing === null || governing.directive === 'default-src')
      ? notice({
          title: 'CSP frame-src/child-src is not explicitly set.',
          detail:
            'Without an explicit frame-src policy, iframes follow default-src (or are unrestricted). Adyen describes this as functional but not stable for 3D Secure issuer iframes.',
          remediation:
            'Add an explicit frame-src directive to your Content-Security-Policy. Adyen recommends frame-src * so that issuer 3D Secure iframes can load.',
          docsUrl: PCI_EXTERNAL_SOURCES_DOCS_URL,
        })
      : pass('CSP frame-src is compatible with Adyen 3D Secure iframe guidance.');
  },
});
