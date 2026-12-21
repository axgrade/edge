import {
  alternateLink,
  canonicalLink,
  DISCOVERY_FILE,
  HEADER,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
  TWIN_SUFFIX,
} from '../../src/contract.js';
import { sha256Hex } from '../../src/defaults.js';
import { HomeLink } from '../../src/enums/home-link.enum.js';
import { HttpMethod } from '../../src/enums/http-method.enum.js';
import { type EdgeManifest } from '../../src/gateway-types.js';

export interface Representation {
  markdown: string;
  generationId: string;
}

export function isApproved(manifest: EdgeManifest, path: string): boolean {
  return (
    manifest.approvedPrefixes.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    ) || manifest.pathHashes.includes(sha256Hex(path))
  );
}

export function prefersMarkdown(headers: Headers): boolean {
  const accept = headers.get(HEADER.accept) ?? '';
  const markdownAt = accept.indexOf(MEDIA_TYPE.markdown);
  const htmlAt = accept.indexOf(MEDIA_TYPE.html);

  return markdownAt >= 0 && (htmlAt < 0 || markdownAt < htmlAt);
}

export function markdownResponse(
  request: Request,
  { markdown, generationId }: Representation,
): Response {
  const url = new URL(request.url);
  const path = htmlPathOf(url.pathname);
  const etag = `"${generationId}"`;

  // Constraint: RFC 9110 §13.1.2 — weak comparison, a list, or `*`.
  const isUnchanged = (request.headers.get(HEADER.ifNoneMatch) ?? '')
    .split(',')
    .map((tag) => tag.trim().replace(/^W\//, ''))
    .some((tag) => tag === '*' || tag === etag);

  return new Response(
    isUnchanged || request.method === HttpMethod.Head.valueOf()
      ? null
      : markdown,
    {
      status: isUnchanged ? 304 : 200,
      headers: {
        [HEADER.etag]: etag,
        [HEADER.contentType]: MARKDOWN_CONTENT_TYPE,
        [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
        [HEADER.vary]: HEADER.accept,
        [HEADER.link]: canonicalLink(`${url.origin}${path}`),
        [HEADER.generation]: generationId,
      },
    },
  );
}

export function isListed(manifest: EdgeManifest, path: string): boolean {
  return manifest.pathHashes.includes(sha256Hex(path));
}

export function withAlternateLink(origin: Response, path: string): Response {
  // Workaround: undici cancels an unlocked body when its Response is garbage-collected; piping locks it.
  const body = origin.body?.pipeThrough(new TransformStream()) ?? null;
  const response = new Response(body, origin);

  // Constraint: append, never replace: the origin's own Link header survives.
  response.headers.append(HEADER.link, alternateLink(path));
  response.headers.append(HEADER.vary, HomeLink.VaryAccept);

  return response;
}

export function htmlPathOf(pathname: string): string {
  return pathname.endsWith(TWIN_SUFFIX)
    ? pathname.slice(0, -TWIN_SUFFIX.length)
    : pathname;
}

export function isAgentOnly(request: Request): boolean {
  // Constraint: a browser never asks for a twin, a discovery file or markdown, so only these wait out a cold start.
  const { pathname } = new URL(request.url);

  return (
    pathname.endsWith(TWIN_SUFFIX) ||
    Object.values(DISCOVERY_FILE).some(({ path }) => path === pathname) ||
    prefersMarkdown(request.headers)
  );
}
