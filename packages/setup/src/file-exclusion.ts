import {
  AFTER_DOT_TEXTS,
  ALTERNATIVE,
  EMPTY,
  SCRIPT_NOT_JSON,
} from './contract.js';

export function skipsOnlyAssets(exclusion: string): boolean {
  // Constraint: only `.*\.` or `[^?]*\.`, then one extension or one group of them, then an optional `$`; any other form stays refused.
  const parts =
    /^(?:\.\*|\[\^\?\]\*)\\\.(?:\((?:\?:)?(?<group>.+)\)|(?<single>[a-z0-9]+))(?<end>\$?)$/.exec(
      exclusion,
    )?.groups;

  if (parts === undefined) {
    return false;
  }

  const { group, single = EMPTY, end } = parts;

  return (group ?? single)
    .split(ALTERNATIVE)
    .filter((extension) => extension !== SCRIPT_NOT_JSON)
    .every((extension) => isAsset(extension, end !== EMPTY));
}

function isAsset(extension: string, isAnchored: boolean): boolean {
  // Constraint: at most one optional letter (jpe?g, woff2?), so the two spellings below are all it matches.
  if (!/^[a-z0-9]+(?:\?[a-z0-9]*)?$/.test(extension)) {
    return false;
  }

  const spellings = [
    extension.replace(/\?/, EMPTY),
    extension.replace(/.\?/, EMPTY),
  ];

  // Constraint: without `$` the exclusion also skips every longer text: `js` skips .json too.
  return AFTER_DOT_TEXTS.every((text) =>
    spellings.every((spelling) =>
      isAnchored ? text !== spelling : !text.startsWith(spelling),
    ),
  );
}
