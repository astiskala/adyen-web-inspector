import { hasCapturedCheckoutConfig } from '../../../shared/scan-evidence.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readPayButtonVisibility, type HiddenBy } from '../../pay-button.js';
import { SIGNAL_LIST } from './shared.js';

const METHOD_LABELS = {
  paypal: 'PayPal',
  klarna: 'Klarna',
} as const;

const HIDDEN_BY_PHRASES: Record<HiddenBy, string> = {
  rendered: 'rendered with showPayButton: false',
  'method-config': 'has showPayButton: false in paymentMethodsConfiguration',
  'checkout-config': 'inherits showPayButton: false from AdyenCheckout',
};

export const callbackCustomPayButtonCompatibility = defineCheck({
  id: 'callback-custom-pay-button-compatibility',
  category: 'callbacks',
  description: [
    "Fails for PayPal and warns for Klarna when the component's own pay button is hidden. The scan prefers what the component reported rendering, then the method configuration, then checkout-level `showPayButton` for a known offered method ([evidence precedence](/src/checks/pay-button.ts)). Click to Pay keeps its own button regardless of that option. Skips without visibility evidence.",
  ],
  outcomes: {
    pass: true,
    warn: { impact: 'medium', certainty: 'confirmed' },
    fail: true,
    skip: true,
  },
  run: (payload, { unverified, pass, warn, fail }) => {
    const { hidden, reported } = readPayButtonVisibility(payload);
    if (hidden.length > 0) {
      const labels = hidden.map(({ method }) => METHOD_LABELS[method]);
      const causes = hidden.map(
        ({ method, hiddenBy }) => `${METHOD_LABELS[method]} ${HIDDEN_BY_PHRASES[hiddenBy]}`
      );
      const report = hidden.some(({ method }) => method === 'paypal') ? fail : warn;
      return report({
        title: `Custom pay button used with unsupported payment methods: ${SIGNAL_LIST.format(labels)}.`,
        detail: `Adyen Web does not support a custom pay button for PayPal or Klarna. With showPayButton set to false, PayPal renders no button and rejects submit() calls. Detected: ${causes.join('; ')}.`,
        remediation:
          'Keep showPayButton set to true for PayPal and Klarna, so that shoppers use the button the component renders. For example, override it in their component or paymentMethodsConfiguration entry.',
        docsUrl:
          'https://docs.adyen.com/online-payments/web-best-practices/#unsupported-payment-methods',
      });
    }
    if (reported) return pass('PayPal and Klarna keep the pay button their component renders.');

    const isObserved = hasCapturedCheckoutConfig(payload.page) || payload.analytics !== null;
    return unverified(
      'Custom pay button compatibility check skipped.',
      isObserved
        ? 'No component reported its pay button in Adyen checkout analytics. Possible causes: analytics are disabled, Adyen Web is earlier than v6, or the scan ran within about 10 seconds of checkout rendering. Scan again after checkout has been open for a few seconds.'
        : SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
    );
  },
});
