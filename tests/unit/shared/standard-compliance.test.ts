import { describe, it, expect } from 'vitest';
import { readImplementationAttributes } from '../../../src/shared/implementation-attributes';
import { computeStandardCompliance } from '../../../src/shared/standard-compliance';
import type { ScanPayload } from '../../../src/shared/types';
import {
  makeScanPayload,
  makeCheckoutPage,
  makeAnalytics,
  makeVersionInfo,
  makeCapturedCheckoutConfig,
} from '../../fixtures/makeScanPayload';

function assess(payload: ScanPayload): ReturnType<typeof computeStandardCompliance> {
  return computeStandardCompliance(
    payload.versionInfo.detected,
    readImplementationAttributes(payload)
  );
}

describe('computeStandardCompliance', () => {
  it('is met when minimum version, Sessions flow, and Drop-in are detected', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'dropin', sessionId: 'session-123' }),
      versionInfo: makeVersionInfo({ detected: '6.30.0' }),
    });

    const result = assess(payload);

    expect(result).toEqual({ status: 'met', reasons: [] });
  });

  it('accepts a newer version without requiring the exact latest release', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'dropin', sessionId: 'session-123' }),
      versionInfo: makeVersionInfo({ detected: '6.31.1', latest: '6.32.0' }),
    });

    const result = assess(payload);

    expect(result.status).toBe('met');
  });

  it('is not met when the version is below the documented minimum', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'dropin', sessionId: 'session-123' }),
      versionInfo: makeVersionInfo({ detected: '6.29.0' }),
    });

    const result = assess(payload);

    expect(result).toEqual({
      status: 'not-met',
      reasons: ['Web Drop-in 6.30.0 or later is required.'],
    });
  });

  it('does not apply to an Advanced flow integration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
      }),
      analytics: makeAnalytics({ flavor: 'dropin' }),
      versionInfo: makeVersionInfo({ detected: '6.30.0' }),
    });

    const result = assess(payload);

    expect(result).toEqual({
      status: 'not-applicable',
      reasons: ['This integration uses Advanced flow, not Sessions flow.'],
    });
  });

  it('does not apply to a Components integration', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'components', sessionId: 'session-123' }),
      versionInfo: makeVersionInfo({ detected: '6.30.0' }),
    });

    const result = assess(payload);

    expect(result).toEqual({
      status: 'not-applicable',
      reasons: ['This integration uses Components, not Drop-in.'],
    });
  });

  it('names every difference, not the version, when the integration is another kind', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: { captured: makeCapturedCheckoutConfig() },
      }),
      analytics: makeAnalytics({ flavor: 'components' }),
      versionInfo: makeVersionInfo({ detected: '6.29.0' }),
    });

    const result = assess(payload);

    expect(result).toEqual({
      status: 'not-applicable',
      reasons: [
        'This integration uses Advanced flow, not Sessions flow.',
        'This integration uses Components, not Drop-in.',
      ],
    });
  });

  it('is unknown, not unmet, when the SDK version cannot be verified', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
      }),
      analytics: makeAnalytics({ flavor: 'dropin', sessionId: 'session-123' }),
      versionInfo: makeVersionInfo({ detected: null }),
    });

    const result = assess(payload);

    expect(result).toEqual({
      status: 'unknown',
      reasons: ['Web Drop-in 6.30.0 or later could not be verified.'],
    });
  });

  it('detects Drop-in from DOM presence when analytics not available', () => {
    const payload = makeScanPayload({
      page: makeCheckoutPage({
        observedConfig: {
          captured: makeCapturedCheckoutConfig({ hasSession: true }),
        },
        hasDropinDOM: true,
      }),
      versionInfo: makeVersionInfo({ detected: '6.30.0', latest: '6.30.0' }),
    });

    const result = assess(payload);

    expect(result.status).toBe('met');
  });

  it('is unknown when neither the flow nor the flavor could be confirmed', () => {
    const result = assess(
      makeScanPayload({ versionInfo: makeVersionInfo({ detected: '6.30.0' }) })
    );

    expect(result).toEqual({
      status: 'unknown',
      reasons: ['Sessions flow could not be confirmed.', 'Drop-in could not be confirmed.'],
    });
  });

  it('is not met below the minimum version, and still names what could not be confirmed', () => {
    const result = assess(
      makeScanPayload({ versionInfo: makeVersionInfo({ detected: '6.29.0' }) })
    );

    expect(result).toEqual({
      status: 'not-met',
      reasons: [
        'Web Drop-in 6.30.0 or later is required.',
        'Sessions flow could not be confirmed.',
        'Drop-in could not be confirmed.',
      ],
    });
  });
});
