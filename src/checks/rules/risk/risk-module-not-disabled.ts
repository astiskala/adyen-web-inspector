import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Risk module setting check skipped.';

export const riskModuleNotDisabled = defineCheck({
  id: 'risk-module-not-disabled',
  category: 'risk',
  description: [
    'Warns at high impact when observed checkout options explicitly set `risk.enabled: false`. Skips if the scan cannot establish the setting. This does not check that collection actually ran; see [`risk-df-iframe`](#risk-df-iframe).',
  ],
  outcomes: { pass: true, warn: { impact: 'high', certainty: 'confirmed' }, skip: true },
  run: (payload, { unverified, warn, pass }) => {
    const risk = readCheckoutField(payload, 'riskEnabled', { includeInferred: false });
    if (risk.state === 'unobserved' && risk.reason === 'no-config') {
      return unverified(SKIPPED, SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED);
    }
    if (risk.state === 'present' && !risk.value) {
      return warn({
        title: 'Risk data collection is explicitly disabled.',
        detail:
          "Disabling browser data collection removes device signals used by Adyen's risk engine and can reduce fraud detection effectiveness.",
        remediation:
          'Remove risk.enabled: false from your AdyenCheckout configuration unless you have intentionally disabled browser data collection after assessing the fraud-detection impact.',
        docsUrl: 'https://docs.adyen.com/risk-management/',
      });
    }
    return risk.state === 'unobserved'
      ? unverified(SKIPPED, 'Risk setting was not visible in partial checkout configuration.')
      : pass('Risk data collection is not explicitly disabled in observed checkout configuration.');
  },
});
