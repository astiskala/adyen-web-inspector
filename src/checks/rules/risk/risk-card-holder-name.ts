import { hasOnlyBancontactCard } from '../../../shared/checkout-signals.js';
import { readCheckoutField } from '../../../shared/scan-evidence.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Cardholder name field check skipped.';

export const riskCardHolderName = defineCheck({
  id: 'risk-card-holder-name',
  category: 'risk',
  description: [
    'Asks for manual review if a rendered new-card form lacks a cardholder name field, or if observed options disable it before a card form renders. Skips stored-card forms, identified Bancontact-only forms, and cases without usable form or config evidence.',
  ],
  outcomes: { pass: true, notice: 'manual', skip: true },
  run: (payload, { skip, pass, notice }) => {
    const { page } = payload;
    if (page.hasOnlyBancontactFormDOM === true || hasOnlyBancontactCard(payload)) {
      return skip(
        SKIPPED,
        'Only a Bancontact card form was identified; the Visa/JCB cardholder-name guidance is not applied to it.'
      );
    }
    let hasHolderName: boolean;
    let title: string;
    if (page.hasNewCardFormDOM === true) {
      hasHolderName = page.hasCardHolderNameDOM === true;
      title = hasHolderName
        ? 'Card form collects the cardholder name.'
        : 'Card form does not show a cardholder name field.';
    } else {
      const configured = readCheckoutField(payload, 'hasHolderName', { includeInferred: false });
      if (page.hasCardDOM === true || configured.state !== 'present') {
        return skip(
          SKIPPED,
          'No rendered new-card form or explicit cardholder name setting in Card configuration was detected.'
        );
      }
      hasHolderName = configured.value;
      title = hasHolderName
        ? 'Card configuration enables the cardholder name field.'
        : 'Card configuration disables the cardholder name field.';
    }
    return hasHolderName
      ? pass(title)
      : notice({
          title,
          detail:
            'For 3D Secure 2, Adyen documents holderName as required for Visa and JCB transactions and recommends including it whenever available for higher authentication rates. If you collect the name elsewhere and send holderName in the /payments request, no change is needed.',
          remediation:
            'Set hasHolderName: true (and holderNameRequired: true where appropriate) in your Card configuration, or confirm that your server sends holderName from another source.',
          docsUrl: 'https://docs.adyen.com/online-payments/3d-secure/api-reference/',
        });
  },
});
