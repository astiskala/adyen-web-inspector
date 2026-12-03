import { describe, expect, it } from 'vitest';
import {
  describeScanFailure,
  EMPTY_TAB_SNAPSHOT,
  EXTRACTION_BLOCKED_ERROR,
  MSG_CHECKOUT_ACTIVITY_CLEARED,
  MSG_CHECKOUT_ACTIVITY_DETECTED,
  MSG_GET_TAB_STATE,
  MSG_SCAN_REQUEST,
  MSG_TAB_STATE_CHANGED,
} from '../../../src/shared/messages';

describe('shared message constants', () => {
  it('remain stable and unique across extension layers', () => {
    const messageTypes = [
      MSG_CHECKOUT_ACTIVITY_DETECTED,
      MSG_CHECKOUT_ACTIVITY_CLEARED,
      MSG_SCAN_REQUEST,
      MSG_GET_TAB_STATE,
      MSG_TAB_STATE_CHANGED,
    ];

    expect(messageTypes).toEqual([
      'CHECKOUT_ACTIVITY_DETECTED',
      'CHECKOUT_ACTIVITY_CLEARED',
      'SCAN_REQUEST',
      'GET_TAB_STATE',
      'TAB_STATE_CHANGED',
    ]);
    expect(new Set(messageTypes)).toHaveProperty('size', messageTypes.length);
  });

  it('describes an empty tab as idle with nothing detected or stored', () => {
    expect(EMPTY_TAB_SNAPSHOT).toEqual({
      result: null,
      checkoutActivity: { detected: false },
      scan: { state: 'idle' },
    });
  });

  it('says a page cannot be scanned when the browser refused the page extractor', () => {
    const error = `${EXTRACTION_BLOCKED_ERROR} for tab 7: Cannot access contents of the page.`;

    expect(describeScanFailure(error)).toEqual({
      message:
        'This page cannot be scanned. Chrome blocks extensions on browser pages, the Chrome Web Store, and some error pages.',
      details: error,
    });
  });

  it('suggests a reload for any other failure, and has no details without an error text', () => {
    expect(describeScanFailure('Tab 7 did not finish loading within 15000ms')).toEqual({
      message: 'Something went wrong while scanning this page. Reload the page and scan again.',
      details: 'Tab 7 did not finish loading within 15000ms',
    });
    expect(describeScanFailure('').details).toBeNull();
  });
});
