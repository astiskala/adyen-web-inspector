import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const tagManager = requireCheck(ALL_CHECKS, '3p-tag-manager');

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
