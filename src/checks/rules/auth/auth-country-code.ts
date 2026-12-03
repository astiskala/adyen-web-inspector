import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { inferredFrom } from './shared.js';

const UNVERIFIED_TITLE = 'countryCode presence cannot be verified.';
const UNVERIFIED_REMEDIATION =
  'Confirm that countryCode is set in your AdyenCheckout configuration or, in the Sessions flow, in your /sessions request.';
const DOCS_URL =
  'https://docs.adyen.com/online-payments/upgrade-your-integration/upgrade-to-web-v6/';

export const authCountryCode = defineCheck({
  id: 'auth-country-code',
  category: 'auth',
  description: [
    'Fails when `countryCode` is verifiably absent outside Sessions. In Sessions the server can supply it, so the same missing field instead needs manual verification. Inferred values and incomplete config also need review. Passes when the scan can read the field from checkout options or a mounted component; no config evidence skips.',
  ],
  outcomes: { pass: true, notice: 'manual', fail: true, skip: true },
  run: (payload, { attributes, pass, fail, unverified, notice }) => {
    const countryCode = readCheckoutField(payload, 'countryCode');
    if (countryCode.state === 'present') {
      return countryCode.source === 'inferred'
        ? notice({
            title: UNVERIFIED_TITLE,
            detail: `countryCode "${countryCode.value}" was observed ${inferredFrom(countryCode.signal)}, but its presence in checkout configuration cannot be verified.`,
            remediation: UNVERIFIED_REMEDIATION,
            docsUrl: DOCS_URL,
          })
        : pass('countryCode is set.');
    }

    if (countryCode.state === 'unobserved' && countryCode.reason === 'no-config') {
      return unverified('Country code check skipped.', SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (countryCode.state === 'unobserved') {
      return notice({
        title: UNVERIFIED_TITLE,
        detail:
          'Only partial checkout configuration was observed; countryCode absence cannot be verified.',
        remediation: UNVERIFIED_REMEDIATION,
        docsUrl: DOCS_URL,
      });
    }

    return attributes.flow.value === 'sessions'
      ? notice({
          title:
            'countryCode is not set in the checkout configuration; confirm the session sets it.',
          detail:
            'In the Sessions flow, countryCode can be set in the /sessions request instead of AdyenCheckout. The Inspector cannot see that server-side request.',
          remediation:
            "Confirm that your /sessions request includes the shopper's countryCode, or set countryCode in your AdyenCheckout configuration.",
          docsUrl: DOCS_URL,
        })
      : fail({
          title: 'countryCode is not set in the checkout configuration.',
          detail:
            "Adyen Web v6 requires countryCode when checkout is initialized and uses it to show the payment methods for the shopper's country.",
          remediation:
            "Set the countryCode property in your AdyenCheckout configuration to the ISO 3166-1 alpha-2 code for the shopper's country.",
          docsUrl: DOCS_URL,
        });
  },
});
