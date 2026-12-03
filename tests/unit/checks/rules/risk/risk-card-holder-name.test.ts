import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeCapturedConfig,
  makeAnalytics,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

describe('risk-card-holder-name', () => {
  const riskHolderName = requireCheck(ALL_CHECKS, 'risk-card-holder-name');

  it('skips Bancontact-only Drop-in markup without relying on analytics', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true, hasOnlyBancontactFormDOM: true }),
    });
    expect(riskHolderName.run(payload).detail).toContain('Bancontact');
  });

  it('skips a standalone Bancontact identified by checkout analytics', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true }),
      analytics: makeAnalytics(
        {},
        { rendered: [{ type: 'bcmc', showPayButton: true }], paymentMethods: ['ideal', 'bcmc'] }
      ),
    });
    expect(riskHolderName.run(payload).severity).toBe('skip');
  });

  it('still reviews scheme cards offered alongside Bancontact', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true }),
      analytics: makeAnalytics({}, { paymentMethods: ['bcmc', 'scheme'] }),
    });
    expect(riskHolderName.run(payload).severity).toBe('notice');
  });

  it.each([true, false])(
    'uses explicit hasHolderName=%s before the Drop-in card form opens',
    (hasHolderName) => {
      const payload = makeScanPayload({
        page: makeCheckoutPage({
          hasDropinDOM: true,
          observedConfig: { captured: makeCapturedConfig({ hasHolderName }) },
        }),
      });
      const result = riskHolderName.run(payload);
      expect(result.severity).toBe(hasHolderName ? 'pass' : 'notice');
      expect(result.title).toContain('configuration');
    }
  );

  it('reads mounted Drop-in configuration too, but never option-shaped page JSON', () => {
    const mounted = makeScanPayload({
      page: makeCheckoutPage({ observedConfig: { component: { hasHolderName: true } } }),
    });
    const inferred = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: { inferred: { 'page-json': { hasHolderName: false } } },
      }),
    });
    expect(riskHolderName.run(mounted).severity).toBe('pass');
    expect(riskHolderName.run(inferred).severity).toBe('skip');
  });

  it('lets the rendered field win over configuration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasNewCardFormDOM: true,
        hasCardHolderNameDOM: true,
        observedConfig: { captured: makeCapturedConfig({ hasHolderName: false }) },
      }),
    });
    expect(riskHolderName.run(payload).title).toBe('Card form collects the cardholder name.');
  });

  it('skips when no new-card form is rendered', () => {
    expect(riskHolderName.run(makeScanPayload()).severity).toBe('skip');
    const storedCardOnly = makeScanPayload({
      page: makeCheckoutPage({ hasCardDOM: true, hasNewCardFormDOM: false }),
    });
    expect(riskHolderName.run(storedCardOnly).severity).toBe('skip');
  });

  it('passes when the card form shows a holder name field', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true, hasCardHolderNameDOM: true }),
    });
    expect(riskHolderName.run(payload).severity).toBe('pass');
  });

  it('requests manual review when the card form has no holder name field', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasNewCardFormDOM: true, hasCardHolderNameDOM: false }),
    });
    const result = riskHolderName.run(payload);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('Visa and JCB');
    expect(result.remediation).toContain('hasHolderName: true');
  });
});
