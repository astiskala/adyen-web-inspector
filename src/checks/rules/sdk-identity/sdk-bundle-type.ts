import type { ImplementationAttributes } from '../../../shared/types.js';
import { isAdyenCheckoutResource } from '../../../shared/adyen-endpoint.js';
import { documentationIntegration } from '../../constants.js';
import { defineCheck } from '../../define-check.js';

const SKIPPED = 'Bundle type check skipped.';
const TREE_SHAKING_REMEDIATION =
  'Consider switching to tree-shakable imports. Instead of importing the entire Adyen Web package, import only the specific payment method components your integration uses. This significantly reduces JavaScript bundle size and improves checkout page load time.';

const IMPORT_DOCS = {
  advanced: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow?platform=Web&integration=Components#add',
  },
  sessions: {
    'Drop-in':
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Drop-in#import-drop-in-with-individual-payment-methods',
    Components:
      'https://docs.adyen.com/online-payments/build-your-integration/sessions-flow?platform=Web&integration=Components#create-the-component',
  },
} as const;

function importDocumentationUrl(attributes: ImplementationAttributes): string {
  const flow = attributes.flow.value === 'sessions' ? 'sessions' : 'advanced';
  return IMPORT_DOCS[flow][documentationIntegration(attributes)];
}

export const sdkBundleType = defineCheck({
  id: 'sdk-bundle-type',
  category: 'sdk-identity',
  description: [
    'Gives a low-impact notice for an `auto` or self-hosted `umd` bundle. Skips Adyen-hosted SDK scripts; for other builds it prefers SDK metadata over analytics. An analytics-only `eslegacy` signal is inconclusive because the `auto` bundle reports it too.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { attributes, skip, unverified, notice, pass }) => {
    const { adyenMetadata, scripts } = payload.page;
    if (scripts.some((s) => isAdyenCheckoutResource(s.src))) {
      return skip(SKIPPED, 'Not applicable for CDN imports.');
    }

    const metadataBundleType = adyenMetadata?.bundleType;
    const analyticsBuildType = payload.analytics?.sdk.buildType;
    if (adyenMetadata === null && analyticsBuildType === undefined) {
      return unverified(SKIPPED, 'AdyenWebMetadata not available.');
    }
    // The auto bundle changes only Core.metadata; analytics keep reporting the es-legacy build.
    if (metadataBundleType === undefined && analyticsBuildType === 'eslegacy') {
      return unverified(
        SKIPPED,
        'Checkout analytics report the es-legacy build, which the NPM auto bundle also uses, and AdyenWebMetadata is not exposed to tell them apart. Adyen Web exposes it by default; remove exposeLibraryMetadata: false from your AdyenCheckout configuration to verify the bundle type.'
      );
    }

    const bundleType = metadataBundleType ?? analyticsBuildType;
    if (bundleType === undefined) {
      return unverified(
        SKIPPED,
        'Neither AdyenWebMetadata nor checkout analytics name a bundle type.'
      );
    }
    if (bundleType === 'auto') {
      return notice({
        title: 'Using the NPM auto bundle.',
        detail:
          'The auto bundle includes all payment methods, increasing bundle size. This is a flexible option if you expect to add new payment methods in the future.',
        remediation: TREE_SHAKING_REMEDIATION,
        docsUrl: importDocumentationUrl(attributes),
      });
    }
    if (bundleType === 'umd') {
      return notice({
        title: 'Using a self-hosted UMD bundle.',
        detail:
          'The UMD bundle registers every payment method component, so the page downloads code for payment methods it never shows.',
        remediation: TREE_SHAKING_REMEDIATION,
        docsUrl: importDocumentationUrl(attributes),
      });
    }
    return pass(`Bundle type "${bundleType}" is optimized.`);
  },
});
