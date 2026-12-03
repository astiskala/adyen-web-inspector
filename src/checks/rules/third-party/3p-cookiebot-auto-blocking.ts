import { hasCardCheckout } from '../../../shared/checkout-signals.js';
import { extractHostname } from '../../../shared/utilities.js';
import { defineCheck } from '../../define-check.js';

const COOKIEBOT_HOSTS = new Set(['consent.cookiebot.com', 'consent.cookiebot.eu']);

export const thirdPartyCookiebotAutoBlocking = defineCheck({
  id: '3p-cookiebot-auto-blocking',
  category: 'third-party',
  description: [
    'Warns when a Cookiebot loader from its `.com` or `.eu` consent host has `data-blockingmode="auto"` on a page showing Card, Custom Card secured fields, or Drop-in. It reports a potential interaction, not that fields were actually blocked.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { skip, pass, warn }) => {
    const { page } = payload;
    if (!hasCardCheckout(payload) && page.hasDropinDOM !== true) {
      return skip(
        'Cookiebot card-field check skipped.',
        'No Card, secured fields, or mounted Drop-in detected.'
      );
    }

    const isAutoBlocking = page.scripts.some(
      (script) =>
        script.blockingMode?.trim().toLowerCase() === 'auto' &&
        COOKIEBOT_HOSTS.has(extractHostname(script.src) ?? '')
    );
    return isAutoBlocking
      ? warn({
          title: 'Cookiebot automatic blocking can prevent Adyen card fields from loading.',
          detail:
            'Automatic blocking can prevent card fields inside Adyen-managed iframes from loading until the shopper gives consent.',
          remediation:
            'Remove data-blockingmode="auto" from the Cookiebot script tag on the checkout page so the card fields can load regardless of cookie consent.',
          docsUrl:
            'https://docs.adyen.com/online-payments/web-best-practices/#prevent-cookiebot-from-blocking-card-fields',
        })
      : pass('No Cookiebot auto-blocking script tag detected.');
  },
});
