import {
  HEADER,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_CONTENT_TYPE,
  MEDIA_TYPE,
} from '../contract.js';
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
  return new Response(request.method === 'HEAD' ? null : markdown, {
    headers: {
      [HEADER.contentType]: MARKDOWN_CONTENT_TYPE,
      [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
      [HEADER.vary]: 'Accept',
      [HEADER.link]: `<${canonical}>; rel="canonical"`,
      [HEADER.generation]: generation,
    },
  });
}

export function withAlternateLink(
  response: Response,
  htmlPath: string,
): Response {
  const contentType = response.headers.get(HEADER.contentType) ?? '';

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
