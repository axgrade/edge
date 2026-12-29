import {
  ALTERNATIVE,
  API_EXCLUSION,
  DOTTED_FILE_EXCLUSION,
  EMPTY,
  EXCLUSION_CLOSING,
  EXCLUSION_OPENING,
  FILE_MATCHERS,
  GROUP_CLOSING,
  GROUP_OPENING,
  HARMLESS_EXCLUSIONS,
  WHOLE_SITE_MATCHERS,
} from './contract.js';
import { PlanWarning } from './enums/plan-warning.enum.js';
import { skipsOnlyAssets } from './file-exclusion.js';

export function siteCoverage(
  entries: readonly string[],
): readonly PlanWarning[] | undefined {
  const covering = entries
    .map((entry) => exclusionsOf(entry))
    .filter((exclusions) => exclusions !== undefined)
    .filter((exclusions) =>
      exclusions.every((exclusion) => isHarmless(exclusion, entries)),
    );

  if (covering.length === 0) {
    return undefined;
  }

  return covering.every((exclusions) => exclusions.includes(API_EXCLUSION))
    ? [PlanWarning.ApiPagesSkipped]
    : [];
}

function exclusionsOf(entry: string): string[] | undefined {
  if (WHOLE_SITE_MATCHERS.has(entry)) {
    return [];
  }

  const isExclusion =
    entry.startsWith(EXCLUSION_OPENING) && entry.endsWith(EXCLUSION_CLOSING);

  return isExclusion
    ? alternativesOf(
        entry.slice(EXCLUSION_OPENING.length, -EXCLUSION_CLOSING.length),
      )
    : undefined;
}

function alternativesOf(pattern: string): string[] {
  const alternatives = [EMPTY];
  let depth = 0;

  for (const character of pattern) {
    depth +=
      Number(character === GROUP_OPENING) - Number(character === GROUP_CLOSING);

    if (character === ALTERNATIVE && depth === 0) {
      alternatives.push(EMPTY);
    } else {
      alternatives.push(`${alternatives.pop() ?? ''}${character}`);
    }
  }

  return alternatives;
}

function isHarmless(exclusion: string, entries: readonly string[]): boolean {
  if (exclusion === DOTTED_FILE_EXCLUSION) {
    return FILE_MATCHERS.every((file) => entries.includes(file));
  }

  return (
    exclusion === API_EXCLUSION ||
    HARMLESS_EXCLUSIONS.has(exclusion) ||
    skipsOnlyAssets(exclusion)
  );
}
