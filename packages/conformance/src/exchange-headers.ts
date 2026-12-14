import {
  canonicalLink,
  HEADER,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_CONTENT_TYPE,
  TRANSPORT_HEADERS,
} from './contract.js';
import { type OriginExchange } from './fixture-origin.js';
import { type VisitorRequest } from './visitor-requests.js';

export function receivedVisitorHeaders(
  { request }: OriginExchange,
  visitor: VisitorRequest,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(visitor.headers).map((name) => [name, request.headers[name]]),
  );
}

export function relayedHeaders(
  response: Response,
  names: string[],
): Record<string, unknown> {
  return Object.fromEntries(
    names.map((name) => [
      name,
      name === HEADER.setCookie
        ? response.headers.getSetCookie()
        : response.headers.get(name),
    ]),
  );
}

export function withoutHeaders(
  headers: OriginExchange['response']['headers'],
  names: readonly string[],
): OriginExchange['response']['headers'] {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !names.includes(name)),
  );
}

export function addedHeaderNames(
  exchange: OriginExchange,
  response: Response,
): string[] {
  const known = new Set([
    ...Object.keys(exchange.response.headers),
    ...TRANSPORT_HEADERS,
  ]);

  return [...response.headers.keys()].filter((name) => !known.has(name));
}

export function isSameVisit(
  { request }: OriginExchange,
  visitor: VisitorRequest,
): boolean {
  return (
    request.path === visitor.path &&
    request.method === visitor.method.valueOf() &&
    request.headers.accept === visitor.headers[HEADER.accept]
  );
}

export interface MarkdownHeaders {
  status: number;
  contentType: string | null;
  cacheControl: string | null;
  generation: string | null;
}

export function markdownHeadersOf({
  status,
  headers,
}: Response): MarkdownHeaders {
  return {
    status,
    contentType: headers.get(HEADER.contentType),
    cacheControl: headers.get(HEADER.cacheControl),
    generation: headers.get(HEADER.generation),
  };
}

export function expectedMarkdownHeaders(generationId: string): MarkdownHeaders {
  return {
    status: 200,
    contentType: MARKDOWN_CONTENT_TYPE,
    cacheControl: MARKDOWN_CACHE_CONTROL,
    generation: generationId,
  };
}

export function canonicalLinksOf(siteUrl: string, path: string): string[] {
  return [canonicalLink(new URL(path, siteUrl).href), canonicalLink(path)];
}
