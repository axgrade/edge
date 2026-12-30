import { LINE_FEED } from '../contract.js';

const WINDOWS_BREAK = /\r\n/g;

export function withLineFeeds(source: string): string {
  return source.replace(WINDOWS_BREAK, LINE_FEED);
}

// Constraint: YAML also breaks a line at a lone carriage return, which would hide a line from a reader that splits at line feeds.
const HIDDEN_BREAK = /(?![\n\t])[\p{Cc}\p{Zl}\p{Zp}]/u;

export function hidesBreak(source: string): boolean {
  return HIDDEN_BREAK.test(withLineFeeds(source));
}
