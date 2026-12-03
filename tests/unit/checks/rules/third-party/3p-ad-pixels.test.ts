import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const adPixels = requireCheck(ALL_CHECKS, '3p-ad-pixels');

function makeScriptPage(srcs: string[]): ReturnType<typeof makeCheckoutPage> {
  return makeCheckoutPage({
    scripts: srcs.map((source) => ({ src: source })),
  });
}

describe('3p-ad-pixels', () => {
  it.each([
    'https://www.googleadservices.com/pagead/conversion.js',
    'https://bat.bing.com/bat.js',
    'https://s.pinimg.com/ct/core.js',
    'https://sc-static.net/scevent.min.js',
  ])('detects advertising loader %s', (source) => {
    const payload = makeScanPayload({ page: makeScriptPage([source]) });
    expect(adPixels.run(payload).severity).toBe('notice');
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
    expect(result.severity).toBe('notice');
    expect(result.title).toContain('Meta Pixel');
  });

  it('warns when TikTok Pixel is detected', () => {
    const payload = makeScanPayload({
      page: makeScriptPage(['https://analytics.tiktok.com/i18n/pixel/events.js']),
    });
    expect(adPixels.run(payload).severity).toBe('notice');
  });
});
