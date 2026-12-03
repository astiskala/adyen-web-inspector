import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeHeader,
  makeDocumentHeaders,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const cspReporting = requireCheck(ALL_CHECKS, 'security-csp-reporting');

describe('security-csp-reporting', () => {
  it('passes when report-to and Reporting-Endpoints are configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
        makeHeader('reporting-endpoints', 'csp-endpoint="https://example.com/csp-reports"'),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('pass');
  });

  it('warns when report-to is set but Reporting-Endpoints is missing', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
      ]),
    });
    expect(cspReporting.run(payload).severity).toBe('warn');
  });

  it('gives a low-impact notice when only the deprecated Report-To header names the endpoint', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'; report-to csp-endpoint"),
        makeHeader(
          'report-to',
          '{"group":"csp-endpoint","max_age":10886400,"endpoints":[{"url":"https://example.com/csp"}]}'
        ),
      ]),
    });
    expect(cspReporting.run(payload)).toMatchObject({
      severity: 'notice',
      impact: 'low',
      title: 'CSP report-to relies on the deprecated Report-To header.',
    });
  });

  it('gives a low-impact notice when only report-uri is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader(
          'content-security-policy',
          "default-src 'self'; report-uri https://reporting.example.com/csp"
        ),
      ]),
    });
    expect(cspReporting.run(payload)).toMatchObject({
      severity: 'notice',
      impact: 'low',
      title: 'CSP report-uri is configured, but report-to is recommended.',
    });
  });

  it('gives a low-impact notice when CSP is present but no reporting is configured', () => {
    const payload = makeScanPayload({
      documentHeaders: makeDocumentHeaders([
        makeHeader('content-security-policy', "default-src 'self'"),
      ]),
    });
    const result = cspReporting.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(result.remediation).toContain('report-to directive');
  });

  it('skips when there is no CSP to report on', () => {
    const payload = makeScanPayload({ documentHeaders: makeDocumentHeaders([]) });
    expect(cspReporting.run(payload)).toMatchObject({
      severity: 'skip',
      detail: 'No Content-Security-Policy header present.',
    });
  });
});
