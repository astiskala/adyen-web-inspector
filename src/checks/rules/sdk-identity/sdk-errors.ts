import type { ReportedError } from '../../../shared/types.js';
import { defineCheck } from '../../define-check.js';

function describeReported({ component, type, code, message }: ReportedError): string {
  const parts = [`${component}:`, type, code, message === undefined ? undefined : `(${message})`];
  return parts.filter((part) => part !== undefined).join(' ');
}

export const sdkErrors = defineCheck({
  id: 'sdk-errors',
  category: 'sdk-identity',
  description: [
    'Warns when Adyen Web itself reported that something went wrong on the page, and lists each report: an Adyen Web error (such as `IMPLEMENTATION_ERROR`) that the page left uncaught or that a call into the SDK threw, an error event in its analytics requests (such as `ApiError` with its code), or a payment method script it gave up loading.',
    'The scan records these from the moment the page loads, without reading the console. An error a bundled SDK throws is seen only when the page leaves it uncaught; an error the page handles in `onError` is seen only when Adyen Web also reports it in analytics; and analytics events are seen once Adyen Web has sent them, which it does not do when analytics are disabled. Console warnings are not read. A pass means only that no error was observed.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' } },
  run: (payload, { pass, warn }) => {
    const errors = [
      ...(payload.page.thrownErrors ?? []).map(({ name, message }) => `${name}: ${message}`),
      ...(payload.analytics?.errors ?? []).map(describeReported),
    ];
    return errors.length === 0
      ? pass(
          'No Adyen Web errors were observed.',
          'The scan sees errors Adyen Web throws uncaught or reports in its analytics; it does not read the console.'
        )
      : warn({
          title:
            errors.length === 1
              ? 'Adyen Web reported an error.'
              : `Adyen Web reported ${errors.length} errors.`,
          observed: errors.join('; '),
          detail:
            'Adyen Web threw these errors or reported them in its analytics requests while the page was open. A component that reports an error can fail to render or to complete a payment.',
          remediation:
            'Fix what each message names. An IMPLEMENTATION_ERROR is a mistake in the checkout configuration, an ApiError is a request Adyen rejected, and an abandoned script download is a payment method script the browser could not load.',
        });
  },
});
