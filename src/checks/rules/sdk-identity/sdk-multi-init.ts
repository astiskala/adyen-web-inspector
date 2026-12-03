import { defineCheck } from '../../define-check.js';

export const sdkMultiInit = defineCheck({
  id: 'sdk-multi-init',
  category: 'sdk-identity',
  description: [
    'Warns when more than one distinct mounted checkout instance is observed, or, if the mount count is unavailable, when interception recorded more than one initialization. A lifetime count can include SPA navigation; it does not show concurrent mounts.',
  ],
  outcomes: { pass: true, warn: 'medium', skip: true },
  run: (payload, { pass, warn, skip }) => {
    const hasMountedCount = payload.page.componentMountCount !== undefined;
    const initCount = payload.page.componentMountCount ?? payload.page.checkoutInitCount;
    if (initCount === undefined || initCount === 0) {
      return skip(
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
    return warn({
      title: hasMountedCount
        ? `${initCount} distinct checkout instances are currently mounted.`
        : `AdyenCheckout initialized ${initCount} times during this page's life.`,
      detail: hasMountedCount
        ? 'Mounted trees expose multiple distinct checkout instances. Components that share one checkout count once. Multiple AdyenCheckout instances link several checkout attempt IDs to one session, so the conversion rate looks lower than it is. Unintended overlapping instances can also duplicate event listeners.'
        : 'This is a lifetime count, not a count of concurrent checkouts. SPA navigation or framework re-renders can initialize checkout again after an earlier instance was removed. Review whether instances overlap before you treat this as a duplicate.',
      remediation:
        'Avoid unintended overlapping checkout instances. Reuse a stable instance for re-renders, and unmount the previous checkout when navigating or replacing it.',
      docsUrl:
        'https://docs.adyen.com/online-payments/web-best-practices/#handle-web-framework-re-renders',
    });
  },
});
