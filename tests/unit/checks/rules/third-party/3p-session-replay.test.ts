import { describe, it, expect } from 'vitest';
import { ALL_CHECKS } from '../../../../../src/checks/index';
import { makeScanPayload, makeCheckoutPage } from '../../../../fixtures/makeScanPayload';
import { requireCheck } from '../../requireCheck';

const sessionReplay = requireCheck(ALL_CHECKS, '3p-session-replay');

function makeScriptPage(srcs: string[]): ReturnType<typeof makeCheckoutPage> {
  return makeCheckoutPage({
    scripts: srcs.map((source) => ({ src: source })),
  });
}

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
