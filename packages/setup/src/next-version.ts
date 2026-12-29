import { intersects, subset, validRange } from 'semver';
import {
  MIDDLEWARE,
  NEXT_SUPPORTED,
  PROXY,
  NEXT_WITH_PROXY,
} from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';

export interface NextConvention {
  newFileName: string;
  mayRunProxy: boolean;
}

export function nextConventionOf(
  range: string,
): NextConvention | RefusalReason {
  // Constraint: tags and workspace or catalog references name no version; an empty range means any.
  if (validRange(range) === null) {
    return RefusalReason.NextVersionUncertain;
  }

  if (!intersects(range, NEXT_SUPPORTED)) {
    return RefusalReason.NextVersionUnsupported;
  }

  if (!subset(range, NEXT_SUPPORTED)) {
    return RefusalReason.NextVersionUncertain;
  }

  return {
    // Constraint: a range that spans both conventions gets the name that every version in it still runs.
    newFileName: subset(range, NEXT_WITH_PROXY) ? PROXY : MIDDLEWARE,
    mayRunProxy: intersects(range, NEXT_WITH_PROXY),
  };
}
