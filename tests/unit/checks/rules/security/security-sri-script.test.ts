import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sriScript = requireCheck(ALL_CHECKS, 'security-sri-script');

describe('security-sri-script', () => {
  it('returns skip when no Adyen scripts are present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [{ src: 'https://example.com/app.js' }],
      }),
    });
    expect(sriScript.run(payload).severity).toBe('skip');
  });

  it('returns pass when Adyen CDN script has SRI attributes', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js',
            integrity: 'sha384-ABC',
            crossorigin: 'anonymous',
          },
        ],
      }),
    });
    expect(sriScript.run(payload).severity).toBe('pass');
  });

  it('accepts SRI on the CDN script path documented for v6 integrations', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://checkoutshopper-test.cdn.adyen.com/sdk/6.31.0/adyen.js',
            integrity: 'sha384-ABC',
            crossorigin: 'anonymous',
          },
        ],
      }),
    });
    expect(sriScript.run(payload).severity).toBe('pass');
  });

  it('does not trust a non-Adyen host with a matching SDK path', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.cdn.adyen.com.example.org/sdk/6.31.0/adyen.js' },
        ],
      }),
    });
    expect(sriScript.run(payload).severity).toBe('skip');
  });

  it('warns when Adyen CDN script is missing SRI', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    const result = sriScript.run(payload);
    expect(result).toMatchObject({ severity: 'warn', impact: 'medium' });
    expect(result.title).toBe('1 Adyen script tag missing SRI attributes.');
    expect(result.detail).toContain('Without SRI');
  });

  it('counts every Adyen script tag that is missing SRI', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://checkoutshopper-test.cdn.adyen.com/sdk/6.31.0/adyen.js' },
          { src: 'https://checkoutshopper-test.adyen.com/checkoutshopper-sdk/5.67.0/adyen.js' },
        ],
      }),
    });
    expect(sriScript.run(payload).title).toBe('2 Adyen script tags missing SRI attributes.');
  });
});
