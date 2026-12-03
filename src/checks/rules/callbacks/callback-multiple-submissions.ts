import { readSubmissionGuard } from '../../callback-source.js';
import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { hasOnlyBuiltInPayButtons } from '../../pay-button.js';

export const callbackMultipleSubmissions = defineCheck({
  id: 'callback-multiple-submissions',
  category: 'callbacks',
  description: [
    'Asks for manual verification if the scan sees no possible guard in applicable `onSubmit` or Sessions `beforeSubmit` source and cannot confirm that all rendered components show their own pay buttons. A possible guard or built-in buttons only is informational. If you also submit from a custom button, verify it stays disabled during submission.',
  ],
  outcomes: { info: true, notice: 'manual', skip: true },
  run: (payload, { attributes, skip, info, notice }) => {
    const guard = readSubmissionGuard(payload, attributes.flow.value);
    if (guard.status === 'unavailable') {
      return skip(
        'Multiple submissions check skipped.',
        guard.reason === 'no-config'
          ? SKIP_REASONS.CHECKOUT_CONFIG_NOT_DETECTED
          : 'Callback source not available.'
      );
    }

    if (guard.guarded) {
      return info(
        'A possible duplicate-submission guard was found in callback source.',
        'A source pattern suggests a guard may be present; its runtime behavior cannot be verified automatically.'
      );
    }
    return hasOnlyBuiltInPayButtons(payload)
      ? info(
          'The pay buttons Adyen Web renders are disabled while a payment is submitted.',
          'Every rendered component reported its own pay button, and Adyen Web sets the component to loading before calling onSubmit, which disables that button. If you also call submit() from your own button, disable it while a payment is in progress.'
        )
      : notice({
          title: 'Ensure your checkout prevents multiple submissions.',
          detail:
            'To prevent duplicate orders, you should disable your pay button as soon as a payment attempt is made.',
          remediation:
            'Inside your onSubmit or beforeSubmit handler, add logic to disable the pay button or set a loading state until the payment lifecycle completes.',
          docsUrl:
            'https://docs.adyen.com/online-payments/web-best-practices/#prevent-multiple-submissions',
        });
  },
});
