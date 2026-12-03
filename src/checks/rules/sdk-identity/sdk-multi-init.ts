import { defineCheck } from '../../define-check.js';

export const sdkMultiInit = defineCheck({
  id: 'sdk-multi-init',
  category: 'sdk-identity',
  description: [
    'Warns when more than one distinct mounted checkout instance is observed, or, if the mount count is unavailable, when interception recorded more than one initialisation. A lifetime count can include SPA navigation; it does not show concurrent mounts.',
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
          : "AdyenCheckout initialised once during this page's life."
      );
    }
    const title = hasMountedCount
      ? 'Multiple distinct checkout instances are currently mounted.'
      : "AdyenCheckout initialised multiple times during this page's life.";
    return warn({
      title: `${title} (count: ${initCount})`,
      detail: hasMountedCount
        ? 'Mounted trees expose multiple distinct checkout instances. Components sharing one checkout count once. Unintended overlapping instances can duplicate event listeners and increase resource use.'
        : 'This is a lifetime count, not a count of concurrent checkouts. SPA navigation or framework re-renders can initialise checkout again after an earlier instance was removed; review whether instances overlap before treating this as a duplicate.',
      remediation:
        'Avoid unintended overlapping checkout instances. Reuse a stable instance for re-renders, and unmount the previous checkout when navigating or replacing it.',
      docsUrl:
        'https://docs.adyen.com/online-payments/web-best-practices/#handle-web-framework-re-renders',
    });
  },
});
