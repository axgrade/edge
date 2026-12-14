import {
  HEADER,
  HTTP_METHOD,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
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

  // Constraint: ADR-133 — exact headers of a markdown representation.
  return new Response(request.method === HTTP_METHOD.head ? null : markdown, {
    headers: {
      [HEADER.contentType]: MARKDOWN_CONTENT_TYPE,
      [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
      [HEADER.vary]: VARY_VALUE,
      [HEADER.link]: `<${canonical}>; rel="canonical"`,
      [HEADER.generation]: generation,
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

  // Order: origin headers may be immutable, so copy into a new Response; the body stays a stream.
  const alternate = new Response(response.body, response);

  alternate.headers.append(
    HEADER.link,
    `<${markdownTwinOf(htmlPath)}>; rel="alternate"; type="${MEDIA_TYPE.markdown}"`,
  );

  return alternate;
}
