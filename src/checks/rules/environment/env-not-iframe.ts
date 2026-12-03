import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const REMEDIATION =
  'Render Drop-in or Components in the top-level page for redirect-based payment methods and 3D Secure. If an iframe is unavoidable, host it on the same domain as its parent. To make redirects navigate the top-level window, set redirectFromTopWhenInIframe to true, and test the return flow.';
const DOCS_URL = 'https://docs.adyen.com/online-payments/web-best-practices/#avoid-iframe-elements';

export const environmentNotIframe = defineCheck({
  id: 'env-not-iframe',
  category: 'environment',
  description: [
    "Warns when checkout runs in a merchant iframe, including a cross-origin iframe with `redirectFromTopWhenInIframe` enabled. Without the flag the warning is suspected: the rule reports the iframe without establishing that redirects fail in it. For a cross-origin parent with the flag set it is confirmed. When that flag is enabled and the parent is same-origin or its origin is unknown, verify top-level redirects manually. Adyen's secured-fields iframes are not the checkout iframe this rule checks.",
  ],
  outcomes: {
    pass: true,
    notice: 'manual',
    warn: { impact: 'medium', certainty: ['confirmed', 'suspected'] },
  },
  run: (payload, { pass, warn, notice }) => {
    if (!payload.page.checkoutInIframe) {
      return pass('Checkout is not embedded inside an iframe.');
    }

    const topRedirect = readCheckoutField(payload, 'redirectFromTopWhenInIframe');
    if (topRedirect.state !== 'present' || !topRedirect.value) {
      return warn({
        title: 'Checkout appears to be rendered inside an <iframe>.',
        detail:
          'Redirect payment flows can fail when checkout runs in an iframe on a different domain from its parent: the frame cannot redirect the top-level page. Embedding checkout can also affect cookies and other payment methods.',
        remediation: REMEDIATION,
        docsUrl: DOCS_URL,
        certainty: 'suspected',
      });
    }
    if (payload.page.isParentSameOrigin === false) {
      return warn({
        title:
          'Checkout runs in a cross-origin iframe, where redirectFromTopWhenInIframe has no effect.',
        detail:
          'Adyen Web redirects the top-level window only when the checkout frame is same-origin with its parent. Here the parent is on another origin, so redirect payment methods and 3D Secure redirects navigate the frame instead of the page.',
        remediation: REMEDIATION,
        docsUrl: DOCS_URL,
        certainty: 'confirmed',
      });
    }
    return notice({
      title: 'Checkout runs in an iframe with redirectFromTopWhenInIframe enabled.',
      detail:
        payload.page.isParentSameOrigin === true
          ? 'The checkout frame is same-origin with its parent, so Adyen Web redirects the top-level window for redirect payment methods. An iframe sandbox without allow-top-navigation can still block that navigation, and cookies or storage in the frame can be partitioned.'
          : 'Adyen Web redirects the top-level window only when the checkout frame is same-origin with its parent; otherwise it redirects the frame itself. The Inspector cannot tell which applies here.',
      remediation:
        'Test redirect payment methods and 3D Secure end to end in this embedded setup, including the return to your checkout. Prefer rendering checkout in the top-level page where possible.',
      docsUrl: DOCS_URL,
    });
  },
});
