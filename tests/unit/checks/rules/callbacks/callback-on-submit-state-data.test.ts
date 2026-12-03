import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import {
  makeScanPayload,
  makeAdyenPayload,
  makeRequest,
  makeAnalytics,
} from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sessionsRequests = [makeRequest('https://checkout-test.adyen.com/v71/sessions')];

describe('callback-on-submit-state-data', () => {
  const stateData = requireCheck(ALL_CHECKS, 'callback-on-submit-state-data');

  const runWith = (onSubmitSource: string | undefined): ReturnType<typeof stateData.run> =>
    stateData.run(
      makeAdyenPayload(
        {},
        onSubmitSource === undefined ? {} : { onSubmitSources: [onSubmitSource] }
      )
    );

  it.each([
    '(state, component, actions) => { post({ paymentMethod: state.data.paymentMethod, amount }); }',
    '(state, component, actions) => { const { paymentMethod, browserInfo } = state.data; post({ paymentMethod, browserInfo }); }',
    '(state, component, actions) => { console.log(state.data); post({ paymentMethod: state.data.paymentMethod }); }',
  ])('reports selected state.data fields without implying server safety: %s', (source) => {
    const result = runWith(source);
    expect(result.severity).toBe('info');
    expect(result.detail).toContain('server must allowlist');
    expect(result.detail).toContain('Inspector cannot inspect your server');
  });

  it.each([
    'async (state, component, actions) => { const result = await makePayment(state.data); actions.resolve(result); }',
    'onSubmit: async (state, component, actions) => { await fetch("/payments", { body: JSON.stringify({ ...state.data, browserInfo }) }); }',
    'async onSubmit(s, component, actions) { const res = await api(s?.data); actions.resolve(res); }',
    '($state, component, actions) => submit($state.data)',
    'function (state, component, actions) { const body = { data: state.data }; post(body); }',
    '(state) => { const { clientStateDataIndicator, ...rest } = state.data; post(rest); }',
  ])('requests manual review of the server when state.data is passed on whole: %s', (source) => {
    const result = runWith(source);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('Forwarding state.data to your server is expected.');
    expect(result.detail).toContain('Inspector cannot inspect your server');
    expect(result.remediation).toContain('copy only expected state.data fields into /payments');
    expect(result.remediation).toContain('check paymentMethod.type against the methods you offer');
    expect(result.remediation).toContain(
      'Take amount, reference, merchantAccount, and returnUrl from your server’s order record.'
    );
    expect(result.remediation).toContain(
      'If clientStateDataIndicator reaches Adyen, review the allowlist; removing the flag alone fixes nothing.'
    );
    expect(result.remediation).toContain(
      'In test, add a harmless extra field to state.data, make a test payment, and check the Adyen API logs to see if it arrived.'
    );
  });

  it('warns when onSubmit combines state.data with fields the server should set', () => {
    const payload = makeAdyenPayload(
      {},
      {
        onSubmitSources: [
          '(state, component, actions) => fetch("/payments", { body: JSON.stringify({ ...state.data, amount: cart.total, reference }) })',
        ],
      },
      { analytics: makeAnalytics({ flavor: 'dropin' }) }
    );
    const result = stateData.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('onSubmit sets amount and reference together with state.data');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/build-your-integration/advanced-flow/?platform=Web&integration=Drop-in#make-a-payment'
    );
  });

  it('links Components docs for non-Drop-in integrations', () => {
    expect(runWith('(state) => post(state.data)').docsUrl).toContain(
      'integration=Components#make-a-payment'
    );
  });

  it('requests manual review when selected fields are found in truncated source', () => {
    const source = `(state, component, actions) => { post({ paymentMethod: state.data.paymentMethod }); ${'x'.repeat(1200)}`;
    const result = runWith(source);
    expect(result).toMatchObject({ severity: 'notice', impact: 'manual' });
    expect(result.detail).toContain('reached the capture limit');
  });

  it('requests manual review when truncation leaves forwarding unknown', () => {
    expect(runWith('x'.repeat(1200))).toMatchObject({ severity: 'notice', impact: 'manual' });
  });

  it.each([
    '(state, component, actions) => { submit(state); }',
    '({ data }, component, actions) => submit(data)',
    '(state, component, actions) => { if (state.isValid) submit(); }',
    '(state, component, actions) => { log(state.data.paymentMethod.type); }',
    '(state, component, actions) => { post({ paymentMethod: store.state.data }); }',
    'doSomething()',
    'handler',
    'function () { submit(arguments[0]); }',
    '(state',
  ])('reports uncertainty when forwarding cannot be classified: %s', (source) => {
    expect(runWith(source).severity).toBe('info');
  });

  it('skips when config, source, or Advanced flow evidence is unavailable', () => {
    expect(stateData.run(makeScanPayload()).severity).toBe('skip');
    expect(runWith(undefined).severity).toBe('skip');
    const sessions = makeAdyenPayload(
      {},
      { onSubmitSources: ['(state) => submit(state.data.paymentMethod)'] },
      { capturedRequests: sessionsRequests }
    );
    expect(stateData.run(sessions).severity).toBe('skip');
  });
});
