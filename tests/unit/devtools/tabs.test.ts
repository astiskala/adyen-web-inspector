import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BestPracticesTab,
  NetworkTab,
  OverviewTab,
  SkippedChecksTab,
  SecurityTab,
} from '../../../src/devtools/panel/tabs';
import { IssueList } from '../../../src/popup/components/IssueList';
import { compareScans } from '../../../src/shared/export-report';
import type { ScanResult } from '../../../src/shared/types';
import {
  makeAdyenPayload,
  makeHeader,
  makeDocumentHeaders,
  makeScanPayload,
  makeScanResult,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

const host = document.createElement('div');

afterEach(async () => {
  await act(() => {
    render(null, host);
  });
});

function makeResult(): ScanResult {
  return makeScanResult({
    checks: [
      {
        id: '3p-no-sri',
        category: 'third-party',
        severity: 'skip',
        title: 'Third-party SRI check skipped.',
        detail: 'No third-party scripts detected.',
      },
      {
        id: 'env-cdn-mismatch',
        category: 'environment',
        severity: 'skip',
        title: 'CDN mismatch check skipped.',
      },
      {
        id: 'security-csp-present',
        category: 'security',
        severity: 'skip',
        title: 'CSP presence check skipped.',
        detail: 'Document response headers were not captured.',
        unverified: true,
      },
      {
        id: 'security-sri-css',
        category: 'security',
        severity: 'warn',
        title: 'CSS integrity missing',
        impact: 'high',
      },
    ],
    health: {
      score: 80,
      passing: 4,
      failing: 0,
      warnings: 1,
      total: 5,
      unverified: 0,
      tier: 'issues',
    },
    payload: makeScanPayload({
      capturedRequests: [
        { url: 'https://example.com/metrics', type: 'other', responseHeaders: [], statusCode: 200 },
        {
          url: 'https://checkoutshopper-test.adyen.com/collect',
          type: 'other',
          responseHeaders: [],
          statusCode: 200,
        },
      ],
    }),
  });
}

describe('DevTools finding views', () => {
  it('renders skip reasons from the same projection as exports', () => {
    render(h(SkippedChecksTab, { result: makeResult() }), host);
    const reasons = (label: string): (string | null)[] =>
      [...host.querySelectorAll(':scope table')]
        .filter((table) => table.getAttribute('aria-label') === label)
        .flatMap((table) => [...table.querySelectorAll(':scope tbody td:nth-child(2)')])
        .map((reason) => reason.textContent);

    expect(host.textContent).toContain('Third-party SRI check skipped.');
    expect(host.textContent).toContain('CDN mismatch check skipped.');
    expect(reasons('Checks that could not be verified')).toEqual([
      'Document response headers were not captured.',
    ]);
    expect(reasons('Checks that do not apply')).toEqual(['No third-party scripts detected.', '—']);
    expect([...host.querySelectorAll('h2')].map((heading) => heading.textContent)).toEqual([
      'Could not verify 1',
      'Not applicable 2',
    ]);
  });

  it('filters captured requests and groups security findings with the shared rules', () => {
    const result = makeResult();
    render(h(NetworkTab, { result }), host);
    expect(host.textContent).toContain('checkoutshopper-test.adyen.com/collect');
    expect(host.textContent).not.toContain('example.com/metrics');

    const onViewEvidence = vi.fn();
    render(h(SecurityTab, { result, onViewEvidence }), host);
    expect(host.textContent).toContain('High impact');
    expect(host.textContent).toContain('CSS integrity missing');
    expect(host.textContent).toContain('1 security check could not be verified.');
    expect(host.querySelector('details')?.open).toBe(true);
    expect(host.querySelector(':scope details h3')?.textContent).toBe('Warning 1');

    [...host.querySelectorAll('button')]
      .find((button) => button.textContent === 'View requests and headers')
      ?.click();
    expect(onViewEvidence).toHaveBeenCalledWith('Network');
  });

  it('opens only the most severe group and links best-practice findings to the extracted config', () => {
    const onViewEvidence = vi.fn();
    const result = makeScanResult({
      checks: [
        { id: 'auth-locale', category: 'auth', severity: 'warn', title: 'Locale missing' },
        { id: 'auth-country-code', category: 'auth', severity: 'fail', title: 'Country missing' },
        { id: 'callback-on-error', category: 'callbacks', severity: 'skip', title: 'Skipped' },
        {
          id: 'risk-module-not-disabled',
          category: 'risk',
          severity: 'skip',
          title: 'Risk skipped',
          unverified: true,
        },
        {
          id: 'auth-client-key',
          category: 'auth',
          severity: 'skip',
          title: 'Key',
          unverified: true,
        },
      ],
    });

    render(h(BestPracticesTab, { result, onViewEvidence }), host);

    expect([...host.querySelectorAll('details')].map((group) => group.open)).toEqual([true, false]);
    expect(host.textContent).toContain('2 best-practice checks could not be verified.');
    host.querySelector<HTMLButtonElement>('button.linkButton')?.click();
    expect(onViewEvidence).toHaveBeenCalledWith('Extracted config');
  });

  it('says a tab has no findings among the checks that ran', () => {
    render(h(SecurityTab, { result: makeScanResult(), onViewEvidence: vi.fn() }), host);

    expect(host.textContent).toContain('No security findings in the checks that ran.');
    expect(host.textContent).toContain('No successful security checks recorded.');
    expect(host.textContent).not.toContain('could not be verified');
  });
});

describe('DevTools empty and unobserved values', () => {
  it('shows a dash for requests whose status was not observed', () => {
    const result = makeScanResult({
      payload: makeScanPayload({
        capturedRequests: [
          {
            url: 'https://checkoutshopper-test.adyen.com/sdk.js',
            type: 'script',
            responseHeaders: [],
            statusCode: 0,
          },
        ],
      }),
    });

    render(h(NetworkTab, { result }), host);

    expect([...host.querySelectorAll('td')].map((cell) => cell.textContent)).toContain('—');
  });

  it('says so when no check was skipped', () => {
    render(h(SkippedChecksTab, { result: makeScanResult({ checks: [] }) }), host);

    expect(host.textContent).toContain('Every applicable check could be verified.');
    expect(host.textContent).toContain('No checks were skipped as not applicable.');
  });

  it('shows the checkout document headers, or that the scan could not read them', () => {
    const documentHeaders = makeDocumentHeaders([makeHeader('x-content-type-options', 'nosniff')]);
    const observed = makeScanResult({ payload: makeScanPayload({ documentHeaders }) });
    render(h(NetworkTab, { result: observed }), host);
    expect(
      host.querySelector('table[aria-label="Checkout document headers"]')?.textContent
    ).toContain('x-content-type-optionsnosniff');

    const unread = makeScanResult({
      payload: makeScanPayload({ documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS }),
    });
    render(h(NetworkTab, { result: unread }), host);
    expect(host.textContent).toContain("could not read the checkout document's response headers");
  });
});

describe('finding list', () => {
  it('lists plain titles in Essential when the view has nowhere to open a finding', () => {
    const checks = [
      { id: 'auth-locale', category: 'auth', severity: 'warn', title: 'Locale missing' },
    ] as const;

    render(h(IssueList, { checks, detailed: false }), host);

    expect(host.querySelector('li')?.textContent).toBe('Locale missing');
    expect(host.querySelector(':scope li button')).toBeNull();
  });
});

describe('DevTools overview', () => {
  const failing = makeScanResult({
    checks: [
      { id: 'auth-country-code', category: 'auth', severity: 'fail', title: 'Country missing' },
      { id: 'auth-locale', category: 'auth', severity: 'fail', title: 'Locale missing' },
      {
        id: 'callback-on-error',
        category: 'callbacks',
        severity: 'warn',
        title: 'onError missing',
      },
      { id: 'sdk-flavor', category: 'sdk-identity', severity: 'info', title: 'Flavor: Drop-in.' },
    ],
  });

  it('lists observations and omits the comparison until the page was scanned twice', () => {
    render(h(OverviewTab, { result: failing, comparison: null }), host);

    expect(host.querySelector('table[aria-label="Observations"]')?.textContent).toContain(
      'Flavor: Drop-in.'
    );
    expect(host.textContent).not.toContain('Since the previous scan');
  });

  it('explains incomplete coverage in the overview', () => {
    const result = makeScanResult({
      payload: makeAdyenPayload(),
      checks: [
        { id: 'auth-locale', category: 'auth', severity: 'pass', title: 'Locale set' },
        { id: 'auth-country-code', category: 'auth', severity: 'pass', title: 'Country set' },
        {
          id: 'security-csp-present',
          category: 'security',
          severity: 'skip',
          title: 'CSP presence check skipped',
          unverified: true,
        },
      ],
    });
    render(h(OverviewTab, { result, comparison: null }), host);

    const health = host.querySelector('[aria-label="Integration health"]');
    expect(health?.textContent).toContain('No fails or warnings · 1 not verified');
    expect(health?.textContent).toContain('1 check could not be verified; see the skipped checks.');
    expect(host.querySelector('[aria-label="Findings"]')?.textContent).toContain(
      'No fails or warnings in the 2 checks that ran. 1 could not be verified.'
    );
  });

  it('shows what was resolved, what is no longer reported, and what is new', () => {
    const fixed = {
      ...makeScanResult({
        checks: [
          { id: 'auth-country-code', category: 'auth', severity: 'pass', title: 'Country set' },
          { id: 'auth-locale', category: 'auth', severity: 'skip', title: 'Locale skipped' },
          {
            id: 'callback-on-error',
            category: 'callbacks',
            severity: 'warn',
            title: 'onError missing',
          },
          {
            id: 'callback-on-submit',
            category: 'callbacks',
            severity: 'fail',
            title: 'onSubmit missing',
          },
        ],
      }),
      scannedAt: '2026-09-28T00:05:00.000Z',
    };

    render(h(OverviewTab, { result: fixed, comparison: compareScans(failing, fixed) }), host);
    const changes = host.querySelector('[aria-label="Changes since the previous scan"]');

    expect([...(changes?.querySelectorAll('li') ?? [])].map((item) => item.textContent)).toEqual([
      'ResolvedCountry missingInspector rule: auth-country-code',
      'No longer reported, not confirmed fixedLocale missingInspector rule: auth-locale',
      'NewonSubmit missingInspector rule: callback-on-submit',
    ]);
    expect(changes?.querySelector('time')?.getAttribute('dateTime')).toBe(failing.scannedAt);
    expect(changes?.textContent).toContain('1 finding is still open.');
  });

  it('says so when nothing changed between two scans', () => {
    const again = { ...failing, scannedAt: '2026-09-28T00:05:00.000Z' };

    render(h(OverviewTab, { result: again, comparison: compareScans(failing, again) }), host);

    expect(host.textContent).toContain('No findings changed.');
    expect(host.textContent).toContain('3 findings are still open.');
  });
});
