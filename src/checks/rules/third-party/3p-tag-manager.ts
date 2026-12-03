import { TAG_MANAGER_PATTERNS } from '../../../shared/constants.js';
import { defineCheck } from '../../define-check.js';
import { findThirdPartyScripts, PCI_SCRIPT_INTEGRITY_DOCS_URL } from './shared.js';

export const thirdPartyTagManager = defineCheck({
  id: '3p-tag-manager',
  category: 'third-party',
  description: [
    'Asks for manual verification when a script URL matches a recognized tag manager or Google tag loader. The URL match does not show what the loader executes. Review authorization, inventory, and integrity controls for checkout scripts.',
  ],
  outcomes: { pass: true, notice: 'manual' },
  run: (payload, { pass, notice }) => {
    const found = findThirdPartyScripts(payload, TAG_MANAGER_PATTERNS);
    return found.length === 0
      ? pass('No known tag managers detected.')
      : notice({
          title: `Tag manager or Google tag detected: ${found.join(', ')}.`,
          detail:
            'Tag managers can dynamically load unreviewed scripts on the payment page, bypassing the script inventory and authorization required by PCI DSS requirement 6.4.3.',
          remediation:
            'Audit all tags that tag managers load on payment pages. Include every script that the tag manager loads in your script inventory, with a written justification.',
          docsUrl: PCI_SCRIPT_INTEGRITY_DOCS_URL,
        });
  },
});
