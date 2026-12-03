import { defineCheck } from '../../define-check.js';

const METHOD_DETAILS = {
  CDN: 'SDK loaded through <script src> from *.cdn.adyen.com.',
  Adyen: 'SDK loaded through <script src> from *.adyen.com (non-CDN host).',
  Unknown: 'No Adyen-hosted SDK script tag was observed; the import method cannot be verified.',
} as const;

export const sdkImportMethod = defineCheck({
  id: 'sdk-import-method',
  category: 'sdk-identity',
  description: [
    'Reports CDN or another Adyen-hosted script when the script URL identifies it. Unknown means the scan did not identify its source, not that it confirmed an npm import.',
  ],
  outcomes: { info: true },
  run: (_payload, { attributes, info }) => {
    const method = attributes.importMethod;
    return info(`Import method: ${method}.`, METHOD_DETAILS[method]);
  },
});
