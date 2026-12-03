import { defineCheck } from '../../define-check.js';

export const sdkMultiInit = defineCheck({
  id: 'sdk-multi-init',
  category: 'sdk-identity',
  description: [
    'Warns when more than one distinct mounted checkout instance is observed. If the mount count is unavailable and interception recorded more than one initialization, asks for manual verification instead: a lifetime count can include SPA navigation and does not show concurrent mounts.',
  ],
  outcomes: {
    pass: true,
    notice: 'manual',
    warn: { impact: 'medium', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, { pass, notice, warn, unverified }) => {
    const hasMountedCount = payload.page.componentMountCount !== undefined;
    const initCount = payload.page.componentMountCount ?? payload.page.checkoutInitCount;
    if (initCount === undefined || initCount === 0) {
      return unverified(
        'Initialization count check skipped.',
        'AdyenCheckout initialization not detected.'
      );
    }

    if (initCount === 1) {
      return pass(
        hasMountedCount
          ? 'One mounted checkout instance detected.'
          : "AdyenCheckout initialized once during this page's life."
      );
    }
    const finding = {
      remediation:
        'Avoid unintended overlapping checkout instances. Reuse a stable instance for re-renders, and unmount the previous checkout when navigating or replacing it.',
      docsUrl:
        'https://docs.adyen.com/online-payments/web-best-practices/#handle-web-framework-re-renders',
    };
    return hasMountedCount
      ? warn({
          ...finding,
          title: `${initCount} distinct checkout instances are currently mounted.`,
          detail:
            'Mounted trees expose multiple distinct checkout instances. Components that share one checkout count once. AdyenCheckout instances that initialize at the same time can each request their own checkout attempt ID, so the conversion rate can look lower than it is. Unintended overlapping instances can also duplicate event listeners.',
        })
      : notice({
          ...finding,
          title: `AdyenCheckout initialized ${initCount} times during this page's life.`,
          detail:
            'This is a lifetime count, not a count of concurrent checkouts. SPA navigation or framework re-renders can initialize checkout again after an earlier instance was removed. Review whether instances overlap before you treat this as a duplicate.',
        });
  },
});
