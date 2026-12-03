import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../src/checks/index';
import { getImpactLevel } from '../../../src/shared/results';
import {
  makeAdyenMetadata,
  makeAdyenPayload,
  makeCheckoutPage,
  makeScanPayload,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';
import { requireCheck, runCheck } from './requireCheck';

describe('ALL_CHECKS registry', () => {
  it('exports a non-empty array of checks', () => {
    expect(ALL_CHECKS.length).toBeGreaterThan(0);
  });

  it('every check has a unique id', () => {
    const ids = ALL_CHECKS.map((c) => c.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('every check has a category', () => {
    for (const check of ALL_CHECKS) {
      expect(check.category).toBeTruthy();
    }
  });

  it('registers exactly 2 v6 deprecation checks, in the version-lifecycle category', () => {
    const checks = ALL_CHECKS.filter(({ id }) => id.startsWith('v6-'));
    expect(checks.map(({ category }) => category)).toEqual([
      'version-lifecycle',
      'version-lifecycle',
    ]);
  });

  it('every check exposes a run function', () => {
    for (const check of ALL_CHECKS) {
      expect(typeof check.run).toBe('function');
    }
  });

  it('attaches check-owned impact to high-priority warnings and low-impact notices', () => {
    const risk = requireCheck(ALL_CHECKS, 'risk-module-not-disabled').run(
      makeAdyenPayload({}, { riskEnabled: false })
    );
    const sri = requireCheck(ALL_CHECKS, 'security-sri-css').run(
      makeScanPayload({
        page: makeCheckoutPage({
          links: [
            {
              href: 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/6.31.0/adyen.css',
              rel: 'stylesheet',
            },
          ],
        }),
      })
    );
    const bundle = requireCheck(ALL_CHECKS, 'sdk-bundle-type').run(
      makeAdyenPayload({ bundleType: 'auto' })
    );

    expect(risk).toMatchObject({ severity: 'warn', impact: 'high' });
    expect(sri).toMatchObject({ severity: 'warn', impact: 'medium' });
    expect(bundle).toMatchObject({ severity: 'notice', impact: 'low' });
    expect(getImpactLevel(risk)).toBe('high');
  });

  it('gives every warning the certainty its rule declares, and no other result one', () => {
    const risk = requireCheck(ALL_CHECKS, 'risk-module-not-disabled').run(
      makeAdyenPayload({}, { riskEnabled: false })
    );
    const actions = requireCheck(ALL_CHECKS, 'callback-actions-pattern').run(
      makeAdyenPayload(
        {},
        {
          onSubmit: 'checkout',
          onSubmitSources: ["(state, component) => component.setStatus('success')"],
        }
      )
    );

    expect(risk).toMatchObject({ severity: 'warn', certainty: 'confirmed' });
    expect(actions).toMatchObject({ severity: 'warn', certainty: 'suspected' });
    for (const check of ALL_CHECKS) {
      const result = runCheck(check, makeAdyenPayload());
      expect(result.certainty === undefined, check.id).toBe(result.severity !== 'warn');
    }
  });

  it('marks a skip as unverified when the scan lacked the evidence to decide', () => {
    const blind = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: makeAdyenMetadata() }),
      documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
    });
    const results = ALL_CHECKS.map((check) => runCheck(check, blind));
    const unverified = results.filter((result) => result.unverified === true);

    expect(unverified.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        'auth-client-key',
        'auth-client-key-rejected',
        'callback-on-submit',
        'callback-on-submit-state-data',
        'callback-multiple-submissions',
        'security-csp-present',
        'security-csp-script-src',
        'security-referrer-policy',
        'v6-deprecated-callbacks',
      ])
    );
    expect(unverified.every(({ severity }) => severity === 'skip')).toBe(true);
  });

  it('leaves a skip unmarked when the check does not apply to the integration', () => {
    const sessions = makeAdyenPayload({}, { hasSession: true });
    const notApplicable = [
      'callback-on-submit',
      'callback-on-submit-state-data',
      'callback-multiple-submissions',
      'security-https',
      'security-csp-script-src',
      'wallet-apple-pay-context',
    ] as const;

    for (const id of notApplicable) {
      const result = requireCheck(ALL_CHECKS, id).run(sessions);
      expect(result, id).toMatchObject({ severity: 'skip' });
      expect(result.unverified, id).toBeUndefined();
    }
  });

  it('serializes issue impact without adding it to non-issues', () => {
    const payloads = [makeScanPayload(), makeAdyenPayload()];
    for (const payload of payloads) {
      for (const check of ALL_CHECKS) {
        const result = runCheck(check, payload);
        if (['fail', 'warn', 'notice'].includes(result.severity)) {
          expect(result.impact).toBe(getImpactLevel(result));
        } else {
          expect(result.impact).toBeUndefined();
        }
      }
    }
  });
});
