import {
  DISCOVERY_CSP,
  ETAG,
  HEADER,
  HTTP_METHOD,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
  NO_TEXT,
  NOSNIFF,
  VARY_VALUE,
} from '../contract.js';
import { headerText } from './headers.js';
import { markdownTwinOf } from './request-path.js';

export interface MarkdownResponseInput {
  request: Request;
  markdown: string;
  generation: string;
  htmlPath: string;
}

export function markdownResponse(input: MarkdownResponseInput): Response {
  const { request, markdown, generation, htmlPath } = input;

  const canonical = new URL(htmlPath, request.url).toString();
  const etag = `"${generation}"`;

  // Constraint: RFC 9110 §13.1.2 — If-None-Match uses weak comparison; `*` matches any current representation.
  const unchanged = headerText(request.headers, HEADER.ifNoneMatch)
    .split(ETAG.separator)
    .map((tag) => tag.trim().replace(ETAG.weak, NO_TEXT))
    .some((tag) => tag === ETAG.any || tag === etag);

  // Constraint: ADR-133 — exact headers of a markdown representation.
  return new Response(
    unchanged || request.method === HTTP_METHOD.head ? null : markdown,
    {
      status: unchanged ? 304 : 200,
      headers: {
        [HEADER.etag]: etag,
        [HEADER.contentType]: MARKDOWN_CONTENT_TYPE,
        [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
        [HEADER.vary]: VARY_VALUE,
        [HEADER.link]: `<${canonical}>; rel="canonical"`,
        [HEADER.generation]: generation,
      },
    },
  );
}

export function bodyBytesOf(request: Request, body: string): number {
  return request.method === HTTP_METHOD.head
    ? 0
    : new TextEncoder().encode(body).byteLength;
}

export interface DiscoveryFile {
  body: string;
  contentType: string;
}

export function discoveryResponse(
  request: Request,
  { body, contentType }: DiscoveryFile,
): Response {
  return new Response(request.method === HTTP_METHOD.head ? null : body, {
    headers: {
      [HEADER.contentType]: contentType,
      [HEADER.contentTypeOptions]: NOSNIFF,
      [HEADER.contentSecurityPolicy]: DISCOVERY_CSP,
    },
  });
}

export function withAlternateLink(
  response: Response,
  htmlPath: string,
): Response {
  const contentType = headerText(response.headers, HEADER.contentType);

  if (!response.ok || !contentType.startsWith(MEDIA_TYPE.html)) {
    return response;
  }

  // Workaround: undici cancels an unlocked body when its Response is garbage-collected; piping locks it, and it stays a stream.
  const body = response.body?.pipeThrough(new TransformStream()) ?? null;

  // Order: origin headers may be immutable, so copy into a new Response.
  const alternate = new Response(body, response);

  alternate.headers.append(
    HEADER.link,
    `<${markdownTwinOf(htmlPath)}>; rel="alternate"; type="${MEDIA_TYPE.markdown}"`,
  );

  return alternate;
}
