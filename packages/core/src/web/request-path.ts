import { MARKDOWN_TWIN } from '../contract.js';

export interface RequestPath {
  htmlPath: string;
  isMarkdownTwin: boolean;
}

export function requestPathOf(url: URL): RequestPath {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const { suffix, root } = MARKDOWN_TWIN;

  if (path === root) {
    return { htmlPath: '/', isMarkdownTwin: true };
  }

  const isMarkdownTwin =
    path.endsWith(suffix) && path.length > suffix.length + 1;

  return {
    htmlPath: isMarkdownTwin ? path.slice(0, -suffix.length) : path,
    isMarkdownTwin,
  };
}

export function markdownTwinOf(htmlPath: string): string {
  return htmlPath === '/'
    ? MARKDOWN_TWIN.root
    : htmlPath + MARKDOWN_TWIN.suffix;
}

export async function hashPath(path: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(path),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function isUnderPrefix(path: string, prefix: string): boolean {
  // Constraint: prefixes match whole segments, so `/docs` never approves `/docs-private`.
  return (
    path === prefix ||
    path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
  );
}
