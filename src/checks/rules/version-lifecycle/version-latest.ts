import type { VersionInfo } from '../../../shared/types.js';
import { compareVersions, parseVersion } from '../../../shared/version-utilities.js';
import { defineCheck } from '../../define-check.js';

const RELEASE_NOTES_URL = 'https://docs.adyen.com/online-payments/release-notes/';
const UPGRADE_URL = 'https://docs.adyen.com/online-payments/upgrade-your-integration/';
const RELEASE_AGE_LIMIT_MONTHS = 6;
const MINOR_BEHIND_DETAIL =
  'Newer minor releases add bug fixes, improvements, and payment methods that this version does not have.';

interface ReleaseAge {
  readonly releasedOn: string;
  readonly stale: boolean;
}

/**
Classifies the detected release against the scan time; null when either date is unknown.
*/
function getReleaseAge(releasedAt: string | undefined, scannedAt: string): ReleaseAge | null {
  if (releasedAt === undefined) return null;
  const released = new Date(releasedAt);
  const scanned = new Date(scannedAt);
  if (Number.isNaN(released.getTime()) || Number.isNaN(scanned.getTime())) return null;
  const limit = new Date(released);
  limit.setUTCMonth(limit.getUTCMonth() + RELEASE_AGE_LIMIT_MONTHS);
  return {
    releasedOn: released.toISOString().slice(0, 10),
    stale: scanned.getTime() > limit.getTime(),
  };
}

type ParsedVersion = NonNullable<ReturnType<typeof parseVersion>>;

interface ComparableVersions {
  readonly detected: string;
  readonly latest: string;
  readonly parsedDetected: ParsedVersion;
  readonly parsedLatest: ParsedVersion;
}

/**
Reads the detected and latest versions for comparison, or why they cannot be compared.
*/
function readComparableVersions({
  detected,
  latest,
}: VersionInfo): ComparableVersions | { readonly skipReason: string } {
  if (detected === null || detected === '') {
    return { skipReason: 'Cannot detect current SDK version.' };
  }
  if (latest === null || latest === '') {
    return { skipReason: 'Cannot fetch latest version from npm.' };
  }
  const parsedDetected = parseVersion(detected);
  const parsedLatest = parseVersion(latest);
  return parsedDetected && parsedLatest
    ? { detected, latest, parsedDetected, parsedLatest }
    : { skipReason: 'Cannot parse version strings.' };
}

export const versionLatest = defineCheck({
  id: 'version-latest',
  category: 'version-lifecycle',
  description: [
    'Compares the detected version with the latest npm release. If behind, a release older than six months warns, as do major drift and minor drift without a confirmed recent release. Patch drift and minor drift confirmed to be within six months give a low-impact notice. Skips if versions cannot be compared.',
  ],
  outcomes: {
    pass: true,
    notice: 'low',
    warn: { impact: 'medium', certainty: 'confirmed' },
    skip: true,
  },
  run: (payload, { pass, unverified, warn, notice }) => {
    const versions = readComparableVersions(payload.versionInfo);
    if ('skipReason' in versions) {
      return unverified('Version comparison skipped.', versions.skipReason);
    }
    const { detected, latest, parsedDetected, parsedLatest } = versions;

    if (compareVersions(parsedLatest, parsedDetected) <= 0) {
      return pass(`Running the latest version (${detected}).`);
    }

    const releaseAge = getReleaseAge(payload.versionInfo.detectedReleasedAt, payload.scannedAt);
    if (releaseAge?.stale === true) {
      return warn({
        title: `Version ${detected} was released on ${releaseAge.releasedOn}, more than ${RELEASE_AGE_LIMIT_MONTHS} months ago (latest: ${latest}).`,
        detail: `Releases older than ${RELEASE_AGE_LIMIT_MONTHS} months miss the fixes, payment method changes, and card scheme updates published since, and fall further behind every month.`,
        remediation: `Update Adyen Web to the latest version, and schedule updates at least every ${RELEASE_AGE_LIMIT_MONTHS} months. Review the release notes for changes between your version and the latest release.`,
        docsUrl: RELEASE_NOTES_URL,
      });
    }

    const isSameMajor = parsedLatest.major === parsedDetected.major;
    if (isSameMajor && parsedLatest.minor === parsedDetected.minor) {
      return notice({
        title: `Version ${detected} is behind latest patch (${latest}).`,
        detail:
          'Newer patch releases contain bug fixes and security patches that this version does not have.',
        remediation:
          'Update Adyen Web to the latest patch version. Patch updates are backward-compatible and low-risk to apply.',
        docsUrl: RELEASE_NOTES_URL,
      });
    }

    if (isSameMajor && releaseAge?.stale === false) {
      return notice({
        title: `Version ${detected} is behind latest minor version (${latest}) but was released within the last ${RELEASE_AGE_LIMIT_MONTHS} months.`,
        detail: MINOR_BEHIND_DETAIL,
        remediation:
          'Plan an update to the latest Adyen Web minor version. Minor releases within the same major version do not introduce breaking changes.',
        docsUrl: UPGRADE_URL,
      });
    }

    return warn(
      isSameMajor
        ? {
            title: `Version ${detected} is behind latest minor version (${latest}).`,
            detail: MINOR_BEHIND_DETAIL,
            remediation:
              'Update Adyen Web to the latest minor version within your current major version. Minor releases do not introduce breaking changes.',
            docsUrl: UPGRADE_URL,
          }
        : {
            title: `Version ${detected} is behind latest major version (${latest}).`,
            detail:
              'Only the latest major version receives new features; earlier major versions receive at most bug fixes and changes required by regulation.',
            remediation:
              'Update Adyen Web to the latest major version. Major releases can include breaking changes. Review the release notes and migration guide, and test the upgrade before you go live.',
            docsUrl: RELEASE_NOTES_URL,
          }
    );
  },
});
