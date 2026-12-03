import {
  AD_PIXEL_PATTERNS,
  ANALYTICS_PATTERNS,
  SESSION_REPLAY_PATTERNS,
  TAG_MANAGER_PATTERNS,
} from '../../../shared/constants.js';
import { COMMON_DETAILS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { isScriptMatchingPattern, PCI_SCRIPT_INTEGRITY_DOCS_URL } from './shared.js';

const KNOWN_PATTERNS = [
  ...TAG_MANAGER_PATTERNS,
  ...ANALYTICS_PATTERNS,
  ...SESSION_REPLAY_PATTERNS,
  ...AD_PIXEL_PATTERNS,
] as const;

export const thirdPartyNoSri = defineCheck({
  id: '3p-no-sri',
  category: 'third-party',
  description: [
    'Asks for manual verification when a recognised third-party script lacks a nonempty `integrity` attribute. Static versioned scripts can use fixed digests; changing loaders may need other integrity controls. The scan does not verify those controls.',
  ],
  outcomes: { pass: true, notice: 'manual' },
  run: (payload, { pass, notice }) => {
    const knownScripts = payload.page.scripts.filter(
      (s) =>
        s.src.startsWith('http') &&
        KNOWN_PATTERNS.some((entry) => isScriptMatchingPattern(s.src, entry))
    );
    if (knownScripts.length === 0) {
      return pass('No known third-party scripts detected for integrity review.');
    }

    const withoutSri = knownScripts.filter((s) => s.integrity === undefined || s.integrity === '');
    return withoutSri.length === 0
      ? pass('Detected third-party scripts have SRI.')
      : notice({
          title: `${withoutSri.length} third-party script(s) loaded without SRI.`,
          detail: `No SRI hash was observed for these scripts. Dynamic versionless loaders such as Google Tag Manager, Google tag, Meta Pixel, Hotjar, Clarity, and Segment change without a versioned URL; pinning an SRI hash can break them on update. PCI DSS requirement 6.4.3 requires a method to assure script integrity, not necessarily SRI. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
          remediation:
            'For static, versioned scripts, use integrity and crossorigin attributes. For changing loaders, review CSP allowlisting, script authorization and inventory, and integrity/change monitoring rather than pinning the loader to a fixed hash. Validate the chosen controls against PCI DSS requirement 6.4.3 with your assessor.',
          docsUrl: PCI_SCRIPT_INTEGRITY_DOCS_URL,
        });
  },
});
