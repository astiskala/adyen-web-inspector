import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readPagePolicy } from '../../page-policy.js';
import {
  CSP_REPORT_ONLY_DETAIL,
  CSP_REPORT_ONLY_TITLE,
  PCI_SCRIPT_SECURITY_DOCS_URL,
} from './shared.js';

export const securityCspPresent = defineCheck({
  id: 'security-csp-present',
  category: 'security',
  description: [
    'Warns when the checkout document has no enforced `Content-Security-Policy` header or applicable head meta policy. A `Content-Security-Policy-Report-Only` header is not enforcement. If the scan cannot read the response headers, it skips instead.',
  ],
  outcomes: { pass: true, warn: { impact: 'medium', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, warn, unverified }) => {
    const policy = readPagePolicy(payload);
    if (policy.status === 'unavailable') {
      return unverified('CSP presence check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    if (policy.status === 'enforced') {
      return policy.delivery === 'header'
        ? pass('Content-Security-Policy header is present.')
        : pass(
            'Content-Security-Policy is set in a meta tag.',
            'Browsers ignore frame-ancestors, report-to, report-uri, and sandbox in a meta tag policy, so set those in a Content-Security-Policy response header.'
          );
    }
    const isReportOnly = policy.reportOnly === true;
    return warn({
      title: isReportOnly ? CSP_REPORT_ONLY_TITLE : 'Content-Security-Policy header is missing.',
      detail: isReportOnly
        ? CSP_REPORT_ONLY_DETAIL
        : 'A CSP helps prevent XSS and data injection attacks on checkout pages. Adyen recommends one to authorize payment page scripts for PCI DSS requirement 6.4.3.',
      remediation: isReportOnly
        ? 'Set an enforced Content-Security-Policy header after testing the policy in report-only mode.'
        : 'Add a Content-Security-Policy header to your checkout page HTTP response.',
      docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
    });
  },
});
