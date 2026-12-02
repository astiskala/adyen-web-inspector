import type { JSX } from 'preact';
import { checkCatalogUrl } from '../../shared/check-catalog.js';
import type { CheckId } from '../../shared/types.js';

/**
Shows the same rule ID that appears in exported JSON.
*/
export function CheckReference({ id }: { readonly id: CheckId }): JSX.Element {
  return (
    <small>
      Inspector rule:{' '}
      <a href={checkCatalogUrl(id)} target="_blank" rel="noopener noreferrer">
        <code>{id}</code>
      </a>
    </small>
  );
}
