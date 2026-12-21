import {
  MARKDOWN_TWIN,
  PATH_HASH_ALGORITHM,
  PATH_SEPARATOR,
  ROOT_PATH,
} from '../contract.js';

export interface RequestPath {
  htmlPath: string;
  isMarkdownTwin: boolean;
}

const ADJACENT = '';

export function withoutTrailingSlashes(path: string): string {
  // Constraint: a scan from the end, not /\/+$/, which backtracks quadratically on a path of many inner slashes.
  let end = path.length;

  while (path[end - 1] === PATH_SEPARATOR) {
    end -= 1;
  }

  return path.slice(0, end);
}

export function requestPathOf(url: URL): RequestPath {
  const path = withoutTrailingSlashes(url.pathname) || ROOT_PATH;
  const { suffix, root } = MARKDOWN_TWIN;

  if (path === root) {
    return { htmlPath: ROOT_PATH, isMarkdownTwin: true };
  }

  const isMarkdownTwin =
    path.endsWith(suffix) && path.length > suffix.length + 1;

  return {
    htmlPath: isMarkdownTwin ? path.slice(0, -suffix.length) : path,
    isMarkdownTwin,
  };
}

export function markdownTwinOf(htmlPath: string): string {
  return htmlPath === ROOT_PATH
    ? MARKDOWN_TWIN.root
    : htmlPath + MARKDOWN_TWIN.suffix;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    PATH_HASH_ALGORITHM,
    new TextEncoder().encode(text),
  );

  // Order: 0x100 | byte keeps the leading zero, then slice drops the extra digit.
  return Array.from(new Uint8Array(digest), (byte) =>
    (0x100 | byte).toString(16).slice(1),
  ).join(ADJACENT);
}

export function isUnderPrefix(path: string, prefix: string): boolean {
  const boundary = prefix.endsWith(PATH_SEPARATOR)
    ? prefix
    : prefix + PATH_SEPARATOR;

  // Constraint: prefixes match whole segments, so `/docs` never approves `/docs-private`.
  return path === prefix || path.startsWith(boundary);
}
