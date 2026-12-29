import {
  AGENT_FILE_EXTENSIONS,
  ALTERNATIVE,
  DOTTED_FILE_EXCLUSION,
  EMPTY,
  EXCLUSION_CLOSING,
  EXCLUSION_OPENING,
  FILE_MATCHERS,
  GROUP_CLOSING,
  GROUP_OPENING,
  HARMLESS_EXCLUSIONS,
  OPTIONAL_MARK,
  WHOLE_SITE_MATCHERS,
} from './contract.js';

export function coversSite(entries: readonly string[]): boolean {
  return entries.some((entry) => {
    const exclusions = exclusionsOf(entry);

    return exclusions?.every((exclusion) => isHarmless(exclusion, entries));
  });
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

  return HARMLESS_EXCLUSIONS.has(exclusion) || skipsOnlyAssets(exclusion);
}

function skipsOnlyAssets(exclusion: string): boolean {
  const extensions = /^\.\*\\\.\((?:\?:)?([a-z0-9?|]+)\)\$$/
    .exec(exclusion)?.[1]
    ?.split(ALTERNATIVE)
    .flatMap((extension) => [
      extension.replaceAll(OPTIONAL_MARK, EMPTY),
      extension.replaceAll(/.\?/g, EMPTY),
    ]);

  return (
    extensions?.every((extension) => !AGENT_FILE_EXTENSIONS.has(extension)) ??
    false
  );
}
