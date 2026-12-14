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

const TRAILING_SLASHES = /\/+$/;
const ADJACENT = '';

export function withoutTrailingSlashes(path: string): string {
  const trailing = TRAILING_SLASHES.exec(path)?.[0].length ?? 0;

  return path.slice(0, path.length - trailing);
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
