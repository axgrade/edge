import { type NextRequest } from 'next/server.js';
import {
  LANGUAGE_SEGMENT,
  MARKDOWN_TWIN,
  MIDDLEWARE_NEXT_HEADER,
  MIDDLEWARE_REWRITE_HEADER,
  PATH_SEPARATOR,
  TRAILING_SLASHES,
} from './contract.js';

const REMOVED = '';

export function letsThrough(request: NextRequest, answer: Response): boolean {
  const target = answer.headers.get(MIDDLEWARE_REWRITE_HEADER);

  return target === null
    ? answer.headers.has(MIDDLEWARE_NEXT_HEADER)
    : showsSamePage(request, target);
}

function showsSamePage(request: NextRequest, target: string): boolean {
  if (!URL.canParse(target, request.url)) {
    return false;
  }

  const asked = segmentsOf(request, request.url);
  const shown = segmentsOf(request, new URL(target, request.url).href);

  if (asked.length === 0) {
    // Constraint: every path ends with the home's empty one, so only a language may stand before the home.
    return shown.length === 0 || isLanguage(shown);
  }

  const prefixLength = shown.length - asked.length;

  // Constraint: whole segments, so `/denied-guide` never shows `/guide`.
  return (
    prefixLength >= 0 &&
    asked.every((segment, index) => segment === shown[prefixLength + index])
  );
}

function segmentsOf(request: NextRequest, href: string): string[] {
  // Constraint: read from a copy, because a middleware may have changed request.nextUrl; the copy keeps the site's basePath and i18n.
  const url = request.nextUrl.clone();

  url.href = href;

  return url.pathname
    .replace(TRAILING_SLASHES, REMOVED)
    .replace(MARKDOWN_TWIN.suffix, REMOVED)
    .split(PATH_SEPARATOR)
    .filter((segment) => segment.length > 0);
}

function isLanguage(segments: readonly string[]): boolean {
  return (
    segments.length === 1 &&
    segments.every((segment) => LANGUAGE_SEGMENT.test(segment))
  );
}
