import {
  BACKSLASH,
  CARRIAGE_RETURN,
  LINE_FEED,
  WINDOWS_LINE_BREAK,
} from './contract.js';

export interface SourceEdit {
  start: number;
  end: number;
  text: string;
}

export function applyEdits(
  source: string,
  edits: readonly SourceEdit[],
): string {
  const ordered = [...edits].sort((left, right) => left.start - right.start);
  let edited = '';
  let position = 0;

  for (const { start, end, text } of ordered) {
    edited += source.slice(position, start) + text;
    position = end;
  }

  return edited + source.slice(position);
}

export function lineBreakOf(source: string): string {
  return source.includes(WINDOWS_LINE_BREAK) ? WINDOWS_LINE_BREAK : LINE_FEED;
}

export function quoted(text: string, quote: string): string {
  const escaped = text
    .replaceAll(BACKSLASH, BACKSLASH.repeat(2))
    .replaceAll(quote, `\\${quote}`)
    .replaceAll(CARRIAGE_RETURN, String.raw`\r`)
    .replaceAll(LINE_FEED, String.raw`\n`);

  return quote + escaped + quote;
}
