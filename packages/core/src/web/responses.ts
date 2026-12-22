import {
  DISCOVERY_CSP,
  type EdgeManifest,
  MARKDOWN_TWIN,
  ROOT_PATH,
  ETAG,
  HEADER,
  HTTP_METHOD,
  MARKDOWN_CACHE_CONTROL,
  MEDIA_TYPE,
  NO_TEXT,
  NOSNIFF,
  VARY_VALUE,
} from '../contract.js';
import { HOME_LINKED_FILES } from '../discovery-paths.js';
import { WebMcpScript } from '../enums/web-mcp-script.enum.js';
import { headerText } from './headers.js';
import { markdownTwinOf } from './request-path.js';

export interface MarkdownResponseInput {
  request: Request;
  markdown: string;
  generation: string;
  htmlPath: string;
  vary: string;
  contentType: string;
}

function isUnchanged(request: Request, etag: string): boolean {
  // Constraint: RFC 9110 §13.1.2 — If-None-Match uses weak comparison; `*` matches any current representation.
  return headerText(request.headers, HEADER.ifNoneMatch)
    .split(ETAG.separator)
    .map((tag) => tag.trim().replace(ETAG.weak, NO_TEXT))
    .some((tag) => tag === ETAG.any || tag === etag);
}

export function markdownResponse(input: MarkdownResponseInput): Response {
  const { request, markdown, generation, htmlPath, vary, contentType } = input;

  const canonical = new URL(htmlPath, request.url).toString();
  const etag = `"${generation}"`;
  const unchanged = isUnchanged(request, etag);

  // Constraint: ADR-133 — exact headers of a markdown representation.
  return new Response(
    unchanged || request.method === HTTP_METHOD.head ? null : markdown,
    {
      status: unchanged ? 304 : 200,
      headers: {
        [HEADER.etag]: etag,
        [HEADER.contentType]: contentType,
        [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
        [HEADER.vary]: vary,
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
  // Constraint: set only for the WebMCP script, the one file a browser loads with every page.
  etag?: string | undefined;
}

export interface ServedFile extends DiscoveryFile {
  isHomeMarkdown: boolean;
}

export function discoveryResponse(
  request: Request,
  { body, contentType, etag, isHomeMarkdown }: ServedFile,
): Response {
  const unchanged = etag !== undefined && isUnchanged(request, etag);

  const response = new Response(
    unchanged || request.method === HTTP_METHOD.head ? null : body,
    {
      status: unchanged ? 304 : 200,
      headers: {
        [HEADER.contentType]: contentType,
        [HEADER.contentTypeOptions]: NOSNIFF,
        [HEADER.contentSecurityPolicy]: DISCOVERY_CSP,
      },
    },
  );

  if (etag !== undefined) {
    response.headers.set(HEADER.etag, etag);
    response.headers.set(HEADER.cacheControl, WebMcpScript.CacheControl);
  }

  // Constraint: the home answers html or markdown by Accept; like any markdown it stays out of shared caches
  // and varies on Accept, so a cache in front never hands it to a browser.
  if (isHomeMarkdown) {
    response.headers.set(HEADER.cacheControl, MARKDOWN_CACHE_CONTROL);
    response.headers.set(HEADER.vary, VARY_VALUE);
  }

  return response;
}

export interface NegotiatedHtml {
  links: readonly string[];
  vary: string;
}

export function withLinks(
  response: Response,
  { links, vary }: NegotiatedHtml,
): Response {
  const contentType = headerText(response.headers, HEADER.contentType);

  if (!response.ok || !contentType.startsWith(MEDIA_TYPE.html)) {
    return response;
  }

  // Workaround: undici cancels an unlocked body when its Response is garbage-collected; piping locks it, and it stays a stream.
  const body = response.body?.pipeThrough(new TransformStream()) ?? null;

  // Order: origin headers may be immutable, so copy into a new Response.
  const linked = new Response(body, response);

  for (const link of links) {
    linked.headers.append(HEADER.link, link);
  }

  // Constraint: the edge negotiated this html against markdown, so a shared cache keys it by what chose it.
  linked.headers.append(HEADER.vary, vary);

  return linked;
}

export function alternateLinkOf(htmlPath: string): string {
  return `<${markdownTwinOf(htmlPath)}>; rel="alternate"; type="${MEDIA_TYPE.markdown}"`;
}

export function homeLinksOf({ files }: EdgeManifest): string[] {
  const served = new Set(files.map(({ path }) => path));
  const links = [...HOME_LINKED_FILES].filter(([path]) => served.has(path));

  return [
    ...(served.has(MARKDOWN_TWIN.root) ? [alternateLinkOf(ROOT_PATH)] : []),
    ...links.map(([path, rel]) => `<${path}>; rel="${rel}"`),
  ];
}

export async function replacing(
  origin: Response | undefined,
  load: () => Promise<DiscoveryFile | undefined>,
): Promise<DiscoveryFile | undefined> {
  // Constraint: the origin's own file wins; ours only replaces its 404, and any failure keeps the origin answer.
  const file =
    origin === undefined || origin.status === 404 ? await load() : undefined;

  if (file !== undefined) {
    await origin?.body?.cancel();
  }

  return file;
}
