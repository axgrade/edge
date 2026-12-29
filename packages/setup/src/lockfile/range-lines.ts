import { EMPTY, LINE_FEED } from '../contract.js';
import { isRegistryRange } from './registry.js';

// Constraint: a key and a plain value in one line, or a key alone. Text over lines, escapes, anchors, aliases, tags, lists and maps in one line can carry an address this does not see, so they do not match.
const KEY =
  /^( *)(?:"[^"\\]*"|'[^']*'|[^\s"'&*!|<>%@`{}[\]#?,:-][^\s:"'#]*(?: +[^\s:"'#]+)*):(.*)$/;

const RANGE =
  /^ +(?:"([^"\\]*)"|'([^']*)'|(\{\}|[^\s"'&*!|>%@`{}[\]#?,:-][^\s#]*(?: +[^\s#]+)*))(?: +#.*| *)$/;

const NO_RANGE = /^(?: +#.*| *)$/;

interface RangeLine {
  indent: number;
  range: string | undefined;
}

export function holdsOnlyRegistryRanges(text: string): boolean {
  const lines = text.split(LINE_FEED).map(rangeLineOf);

  return lines.every((line, index) => {
    if (line === undefined) {
      return false;
    }

    const { indent, range } = line;

    return (
      range === undefined ||
      (isRegistryRange(range) && (lines[index + 1]?.indent ?? 0) <= indent)
    );
  });
}

function rangeLineOf(line: string): RangeLine | undefined {
  const [, indent, rest = EMPTY] = KEY.exec(line) ?? [];
  const range = RANGE.exec(rest)?.slice(1).join(EMPTY);

  return indent === undefined || (range === undefined && !NO_RANGE.test(rest))
    ? undefined
    : { indent: indent.length, range };
}
