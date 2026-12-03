import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const noSri = requireCheck(ALL_CHECKS, '3p-no-sri');

function makeScriptPage(srcs: string[]): ReturnType<typeof makeCheckoutPage> {
  return makeCheckoutPage({
    scripts: srcs.map((source) => ({ src: source })),
  });
}

describe('3p-no-sri', () => {
  it.each([
    'https://www.googletagmanager.com/gtm.js?id=GTM-X',
    'https://www.googletagmanager.com/gtag/js?id=G-X',
    'https://connect.facebook.net/en_US/fbevents.js',
    'https://static.hotjar.com/c/hotjar.js',
    'https://www.clarity.ms/tag/key',
    'https://cdn.segment.com/analytics.js',
  ])(
    'recommends integrity controls without requiring a fixed hash for dynamic loader %s',
    (source) => {
      const payload = makeScanPayload({ page: makeScriptPage([source]) });
      const result = noSri.run(payload);
      expect(result.severity).toBe('notice');
      expect(result.detail).toContain('pinning an SRI hash can break them');
      expect(result.remediation).toContain('CSP allowlisting');
      expect(result.remediation).toContain('integrity or change monitoring');
    }
  );

  it('retains conditional SRI advice for static versioned scripts without guessing that vendor URLs are immutable', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://edge.fullstory.com/1.2.3/fs.js']),
    });
    expect(noSri.run(payload).remediation).toContain(
      'For static, versioned scripts, use integrity and crossorigin'
    );
  });

  it('passes when detected third-party scripts have SRI', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          {
            src: 'https://www.googletagmanager.com/gtm.js?id=GTM-XXXX',
            integrity: 'sha384-abc',
            crossorigin: 'anonymous',
          },
        ],
      }),
    });
    expect(noSri.run(payload).severity).toBe('pass');
  });

  it('returns notice when detected third-party scripts lack SRI', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [
          { src: 'https://www.googletagmanager.com/gtm.js?id=GTM-XXXX' },
          { src: 'https://connect.facebook.net/en_US/fbevents.js' },
        ],
      }),
    });
    const result = noSri.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.title).toContain('2');
  });

  it('passes when scripts do not match known third-party patterns', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [{ src: 'https://cdn.example.com/lib.js' }],
      }),
    });
    expect(noSri.run(payload).severity).toBe('pass');
  });

  it('passes when no external scripts are present', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        scripts: [{ src: '/local/script.js' }],
      }),
    });
    expect(noSri.run(payload).severity).toBe('pass');
  });
});
