import type { InferenceSignal } from '../../../shared/types.js';

/**
Where an inferred value was observed, for notice wording.
*/
export function inferredFrom(signal: InferenceSignal | undefined): string {
  return signal === 'page-json' ? 'in JSON the page parsed' : 'in an Adyen request';
}
