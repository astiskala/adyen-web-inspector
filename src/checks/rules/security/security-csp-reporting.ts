import { SKIP_REASONS } from '../../constants.js';
import { defineCheck } from '../../define-check.js';
import { readDocumentHeader, readPagePolicy } from '../../page-policy.js';
import { CSP_REPORT_ONLY_DETAIL, CSP_REPORT_ONLY_TITLE } from './shared.js';

const REPORTING_DOCS_URL =
  'https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security#report';

export const securityCspReporting = defineCheck({
  id: 'security-csp-reporting',
  category: 'security',
  description: [
    'Warns when enforced CSP declares `report-to` but there is no nonempty `Reporting-Endpoints` header. `report-uri`, no reporting, and report-only CSP with no enforced policy are informational. A pass does not verify endpoint delivery.',
  ],
  outcomes: { pass: true, info: true, warn: 'medium', skip: true },
  run: (payload, { info, pass, warn, skip }) => {
    const policy = readPagePolicy(payload);
    if (policy.status === 'unavailable') {
      return skip('CSP reporting check skipped.', SKIP_REASONS.HEADERS_UNAVAILABLE);
    }
    if (policy.status === 'absent') {
      return policy.reportOnly === true
        ? info(CSP_REPORT_ONLY_TITLE, CSP_REPORT_ONLY_DETAIL)
        : info('CSP reporting check skipped. No CSP header present.');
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
    return policy.declares('report-uri')
      ? info(
          'CSP report-uri is configured, but report-to is recommended.',
          `Migrate from the older report-uri directive to report-to. See: ${REPORTING_DOCS_URL}`
        )
      : info(
          'CSP reporting is not configured.',
          `Configure CSP violation reporting by adding the report-to directive. See: ${REPORTING_DOCS_URL}`
        );
  },
});
