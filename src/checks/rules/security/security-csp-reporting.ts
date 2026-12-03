import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader, readPagePolicy } from '../../page-policy.js';
import { CSP_REPORT_ONLY_DETAIL, CSP_REPORT_ONLY_TITLE } from './shared.js';

const SKIPPED = 'CSP reporting check skipped.';
const REPORTING_DOCS_URL =
  'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security#report';
const REPORT_TO_REMEDIATION =
  'Add a report-to directive to your Content-Security-Policy, and a Reporting-Endpoints response header that maps its endpoint name to your reporting URL.';

export const securityCspReporting = defineCheck({
  id: 'security-csp-reporting',
  category: 'security',
  description: [
    'Warns when enforced CSP declares `report-to` but there is no nonempty `Reporting-Endpoints` header. Gives a low-impact notice for `report-uri` alone or for no reporting. Report-only CSP with no enforced policy is informational. Skips without a CSP or without response headers. A pass does not verify endpoint delivery.',
  ],
  outcomes: { pass: true, info: true, notice: 'low', warn: 'medium', skip: true },
  run: (payload, { info, pass, notice, warn, skip }) => {
    const policy = readPagePolicy(payload);
    if (policy.status === 'unavailable') {
      return skip(SKIPPED, SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    if (policy.status === 'absent') {
      return policy.reportOnly === true
        ? info(CSP_REPORT_ONLY_TITLE, CSP_REPORT_ONLY_DETAIL)
        : skip(SKIPPED, 'No Content-Security-Policy header present.');
    }

    const reportingEndpoints = readDocumentHeader(payload, 'reporting-endpoints');
    const hasReportTo = policy.declares('report-to');
    if (hasReportTo && reportingEndpoints.state === 'present' && reportingEndpoints.value !== '') {
      return pass('CSP reporting is configured with report-to and Reporting-Endpoints.');
    }
    if (hasReportTo) {
      return warn({
        title: 'CSP has report-to, but Reporting-Endpoints header is missing.',
        detail: 'Without a reporting endpoint, CSP violations are not captured for investigation.',
        remediation:
          'Add a Reporting-Endpoints response header that maps your report-to endpoint name.',
        docsUrl: REPORTING_DOCS_URL,
      });
    }
    const hasReportUri = policy.declares('report-uri');
    return notice({
      title: hasReportUri
        ? 'CSP report-uri is configured, but report-to is recommended.'
        : 'CSP reporting is not configured.',
      detail: hasReportUri
        ? "report-uri is the older reporting directive. Adyen's PCI DSS guidance collects CSP violations with report-to and a Reporting-Endpoints header."
        : "No report-to or report-uri directive is set, so CSP violations are not reported. Adyen's PCI DSS guidance collects them with report-to and a Reporting-Endpoints header.",
      remediation: REPORT_TO_REMEDIATION,
      docsUrl: REPORTING_DOCS_URL,
    });
  },
});
