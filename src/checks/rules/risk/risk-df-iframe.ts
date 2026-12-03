import { DF_IFRAME_NAME, DF_IFRAME_URL_PATTERN } from '../../../shared/constants.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Device fingerprint check skipped.';

export const riskDfIframe = defineCheck({
  id: 'risk-df-iframe',
  category: 'risk',
  description: [
    'Asks for manual verification when checkout is active but no Adyen device-fingerprint iframe or matching request was observed, including evidence recorded before the scan. The iframe is removed after it runs, so a late scan cannot prove that it was blocked; reload and scan again. Skips if checkout is inactive or risk collection was explicitly disabled.',
  ],
  outcomes: { pass: true, notice: 'manual', skip: true },
  run: (payload, { attributes, pass, skip, unverified, notice }) => {
    if (!attributes.checkoutActivity) {
      return unverified(SKIPPED, 'No active Adyen checkout detected.');
    }
    const risk = readCheckoutField(payload, 'riskEnabled', { includeInferred: false });
    if (risk.state === 'present' && !risk.value) {
      return skip(
        SKIPPED,
        'Risk data collection is disabled in checkout configuration, so no device fingerprint iframe is expected; the risk module check reports this.'
      );
    }

    const { page, capturedRequests } = payload;
    const hasDfIframe =
      page.deviceFingerprintObserved === true ||
      page.iframes.some((f) => f.name === DF_IFRAME_NAME) ||
      capturedRequests.some((r) => DF_IFRAME_URL_PATTERN.test(r.url));

    return hasDfIframe
      ? pass(
          'Device fingerprint iframe loaded.',
          'Adyen device fingerprint iframe creation was observed; this does not verify successful fingerprint collection.'
        )
      : notice({
          title: 'Device fingerprint iframe was not detected.',
          detail:
            'No device fingerprint iframe activity was observed. Fingerprinting runs once at checkout initialization. Its iframe is removed after completion or error, so a late scan alone cannot prove it was blocked.',
          remediation:
            'Reload the checkout page with the Inspector installed and scan again. If no activity is observed, verify that risk.enabled is not set to false and that CSP, browser extensions, or content blockers are not preventing the fingerprint iframe from loading.',
          docsUrl: 'https://docs.adyen.com/risk-management/',
        });
  },
});
