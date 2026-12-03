import { SESSION_REPLAY_PATTERNS } from '../../../shared/constants.js';
import { defineCheck } from '../../define-check.js';
import { findThirdPartyScripts, PCI_SCRIPT_INTEGRITY_DOCS_URL } from './shared.js';

export const thirdPartySessionReplay = defineCheck({
  id: '3p-session-replay',
  category: 'third-party',
  description: [
    'Warns when a script URL matches a known session replay or screen recording vendor. It cannot tell from the URL whether recording was active or which fields were masked.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' } },
  run: (payload, { pass, warn }) => {
    const found = findThirdPartyScripts(payload, SESSION_REPLAY_PATTERNS);
    return found.length === 0
      ? pass('No known session replay tools detected.')
      : warn({
          title: `Session replay tool detected: ${found.join(', ')}.`,
          detail:
            'Session replay tools record DOM state including payment form fields, risking exposure of sensitive payment data. PCI DSS requirement 6.4.3 requires an inventory and authorization of all scripts on the payment page.',
          remediation:
            'Remove session replay and screen recording tools from payment pages. If retention is justified, include the tool in your script inventory, apply appropriate integrity/change monitoring, and configure it to exclude payment form fields.',
          docsUrl: PCI_SCRIPT_INTEGRITY_DOCS_URL,
        });
  },
});
