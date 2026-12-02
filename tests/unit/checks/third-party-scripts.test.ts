import { describe, it, expect } from 'vitest';
import { THIRD_PARTY_CHECKS } from '../../../src/background/checks/third-party-scripts';
import { makeScanPayload, makeCheckoutPage } from '../../fixtures/makeScanPayload';
import { requireCheck } from './requireCheck';

const tagManager = requireCheck(THIRD_PARTY_CHECKS, '3p-tag-manager');
const sessionReplay = requireCheck(THIRD_PARTY_CHECKS, '3p-session-replay');
const adPixels = requireCheck(THIRD_PARTY_CHECKS, '3p-ad-pixels');
const noSri = requireCheck(THIRD_PARTY_CHECKS, '3p-no-sri');
const cookiebotAutoBlocking = requireCheck(THIRD_PARTY_CHECKS, '3p-cookiebot-auto-blocking');

function makeScriptPage(srcs: string[]): ReturnType<typeof makeCheckoutPage> {
  return makeCheckoutPage({
    scripts: srcs.map((source) => ({ src: source })),
  });
}

describe('3p-tag-manager', () => {
  it.each(['https://cdn.segment.com/analytics.js', 'https://cdn.segment.io/analytics.js'])(
    'identifies Segment on %s',
    (source) => {
      const payload = makeScanPayload({ page: makeScriptPage([source]) });
      expect(tagManager.run(payload).title).toContain('Segment');
    }
  );

  it('labels the Google tag separately from Google Tag Manager', () => {
    const result = tagManager.run(
      makeScanPayload({ page: makeScriptPage(['https://www.googletagmanager.com/gtag/js?id=G-X']) })
    );
    expect(result.title).toContain('Google tag / GA4');
    expect(result.title).not.toContain('Google Tag Manager');
  });

  it.each([
    'https://www.google-analytics.com/analytics.js',
    'https://merchant.example/analytics.js',
    'https://merchant.example/gtm.js?host=cdn.segment.com',
    'https://cdn.segment.com.evil.example/analytics.js',
    'not a URL',
  ])('does not confuse other scripts with tag managers: %s', (source) => {
    const payload = makeScanPayload({ page: makeScriptPage([source]) });
    expect(tagManager.run(payload).severity).toBe('pass');
  });

  it('passes when no tag manager scripts are present', () => {
    const payload = makeScanPayload({ page: makeScriptPage([]) });
    expect(tagManager.run(payload).severity).toBe('pass');
  });

  it('returns notice when Google Tag Manager is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://www.googletagmanager.com/gtm.js?id=GTM-XXXX']),
    });
    const result = tagManager.run(payload);
    expect(result.severity).toBe('notice');
    expect(result.title).toContain('Google Tag Manager');
  });

  it('returns notice when Tealium is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://tags.tealiumiq.com/utag.js']),
    });
    expect(tagManager.run(payload).severity).toBe('notice');
  });
});

describe('3p-session-replay', () => {
  it.each(['cdn.logr-in.com', 'cdn.lr-ingest.io', 'cdn.lr-in.com', 't.contentsquare.net'])(
    'detects replay host %s',
    (host) => {
      const payload = makeScanPayload({ page: makeScriptPage([`https://${host}/script.js`]) });
      expect(sessionReplay.run(payload).severity).toBe('warn');
    }
  );

  it('ignores code markers and vendor names in paths and query strings', () => {
    const payload = makeScanPayload({
      page: makeScriptPage([
        'https://merchant.example/hjid/FS.identify/LogRocket.init.js?url=static.hotjar.com',
      ]),
    });
    expect(sessionReplay.run(payload).severity).toBe('pass');
  });

  it('passes when no session replay tools are present', () => {
    const payload = makeScanPayload({ page: makeScriptPage([]) });
    expect(sessionReplay.run(payload).severity).toBe('pass');
  });

  it('warns when FullStory is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://edge.fullstory.com/s/fs.js']),
    });
    const result = sessionReplay.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('FullStory');
  });

  it('warns when Hotjar is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://static.hotjar.com/c/hotjar.js']),
    });
    expect(sessionReplay.run(payload).severity).toBe('warn');
  });
});

describe('3p-ad-pixels', () => {
  it.each([
    'https://www.googleadservices.com/pagead/conversion.js',
    'https://bat.bing.com/bat.js',
    'https://s.pinimg.com/ct/core.js',
    'https://sc-static.net/scevent.min.js',
  ])('detects advertising loader %s', (source) => {
    const payload = makeScanPayload({ page: makeScriptPage([source]) });
    expect(adPixels.run(payload).severity).toBe('warn');
  });

  it('does not call non-tracking Pinterest assets or URL markers ad pixels', () => {
    const payload = makeScanPayload({
      page: makeScriptPage([
        'https://s.pinimg.com/images/icon.js',
        'https://merchant.example/fbq(',
      ]),
    });
    expect(adPixels.run(payload).severity).toBe('pass');
  });

  it('passes when no ad pixels are present', () => {
    const payload = makeScanPayload({ page: makeScriptPage([]) });
    expect(adPixels.run(payload).severity).toBe('pass');
  });

  it('warns when Meta Pixel is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://connect.facebook.net/en_US/fbevents.js']),
    });
    const result = adPixels.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.title).toContain('Meta Pixel');
  });

  it('warns when TikTok Pixel is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://analytics.tiktok.com/i18n/pixel/events.js']),
    });
    expect(adPixels.run(payload).severity).toBe('warn');
  });
});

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
      expect(result.remediation).toContain('integrity/change monitoring');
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

describe('3p-cookiebot-auto-blocking', () => {
  const autoScript = { src: 'https://consent.cookiebot.com/uc.js', blockingMode: 'auto' };

  it('warns for Cookiebot EU with Custom Card secured fields and no Adyen card markup', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        iframes: [
          {
            src: 'https://checkoutshopper-test.adyen.com/checkoutshopper/securedfields/test_X/5.5.0/securedFields.html',
          },
        ],
        scripts: [{ src: 'https://consent.cookiebot.eu/uc.js', blockingMode: ' AUTO ' }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('warn');
  });

  it('ignores an invalid script URL', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [{ src: 'bad URL', blockingMode: 'auto' }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('warns when Cookiebot automatic blocking could affect Card fields', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasCardDOM: true, scripts: [autoScript] }),
    });
    const result = cookiebotAutoBlocking.run(payload);
    expect(result.severity).toBe('warn');
    expect(result.detail).toContain('card fields');
    expect(result.remediation).toContain('data-blockingmode="auto"');
    expect(result.docsUrl).toBe(
      'https://docs.adyen.com/online-payments/web-best-practices/#prevent-cookiebot-from-blocking-card-fields'
    );
  });

  it('warns when Drop-in is present before a card is selected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ hasDropinDOM: true, scripts: [autoScript] }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('warn');
  });

  it('skips when neither Card nor Drop-in is mounted', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({ adyenMetadata: { version: '6.31.0' }, scripts: [autoScript] }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('skip');
  });

  it('passes for Cookiebot without automatic blocking', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [{ src: autoScript.src }],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('passes for a script on an unrelated host even when configured to block automatically', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        hasCardDOM: true,
        scripts: [
          { src: 'https://consent.cookiebot.com.evil.example/uc.js', blockingMode: 'auto' },
        ],
      }),
    });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });

  it('passes when no scripts are present', () => {
    const payload = makeScanPayload({ page: makeCheckoutPage({ hasDropinDOM: true }) });
    expect(cookiebotAutoBlocking.run(payload).severity).toBe('pass');
  });
});
