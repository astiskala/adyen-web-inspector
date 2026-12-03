import type { JSX } from 'preact';
import { MIN_SUPPORTED_MAJOR_VERSION } from '../../shared/constants.js';
import { EmptyState } from './EmptyState.js';

const UPGRADE_LINK = {
  href: 'https://docs.adyen.com/online-payments/upgrade-your-integration/',
  label: 'Upgrade your integration',
} as const;

interface VersionOutdatedProperties {
  /**
  The detected version, or null when only the pre-v6 checkout API showed it.
  */
  readonly version: string | null;
}

/**
Warning state shown when the detected SDK major version is below support policy.
*/
export function VersionOutdated({ version }: VersionOutdatedProperties): JSX.Element {
  return (
    <EmptyState icon="warn" title="Adyen Web version outdated" tone="warn" link={UPGRADE_LINK}>
      This page uses{' '}
      <strong>
        {version === null ? 'an Adyen Web version earlier than v6' : `Adyen Web v${version}`}
      </strong>
      . Adyen Web Inspector inspects version {MIN_SUPPORTED_MAJOR_VERSION} or later. See
      Adyen&apos;s upgrade guide for what version {MIN_SUPPORTED_MAJOR_VERSION} changes.
    </EmptyState>
  );
}
