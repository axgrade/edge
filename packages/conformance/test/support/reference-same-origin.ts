import { HEADER } from '../../src/contract.js';
import { HomeFile } from '../../src/enums/home-file.enum.js';
import { HomeLink } from '../../src/enums/home-link.enum.js';
import { McpExchange, McpHeader } from '../../src/enums/mcp-exchange.enum.js';
import { type EdgeManifest } from '../../src/gateway-types.js';

const RELAYED_REQUEST_HEADERS = [
  HEADER.accept,
  HEADER.contentType,
  McpHeader.LastEventId,
  McpHeader.ProtocolVersion,
  McpHeader.SessionId,
];

const RELAYED_ANSWER_HEADERS = [
  HEADER.contentType,
  McpHeader.ProtocolVersion,
  McpHeader.SessionId,
];

const BEARER = /^Bearer\s/i;
const SITEMAP_PATH = '/sitemap.xml';

function picked(from: Headers, names: readonly string[]): Headers {
  const headers = new Headers();

  for (const name of names) {
    const text = from.get(name);

    if (text !== null) {
      headers.set(name, text);
    }
  }

  return headers;
}

export async function relayMcp(
  request: Request,
  mcpUrl: string,
): Promise<Response | undefined> {
  const headers = picked(request.headers, RELAYED_REQUEST_HEADERS);
  const authorization = request.headers.get(HEADER.authorization) ?? '';

  if (BEARER.test(authorization)) {
    headers.set(HEADER.authorization, authorization);
  }

  try {
    const answer = await fetch(mcpUrl, {
      method: request.method,
      headers,
      body: request.body && (await request.arrayBuffer()),
    });

    // Constraint: a 5xx is an MCP server that is down; the origin's 404 is kept.
    if (answer.status >= 500) {
      return undefined;
    }

    return new Response(answer.body, {
      status: answer.status,
      headers: picked(answer.headers, RELAYED_ANSWER_HEADERS),
    });
  } catch {
    return undefined;
  }
}

export function isMcpPath(pathname: string): boolean {
  return pathname === McpExchange.Path.valueOf();
}

export function homeLinksOf(manifest: EdgeManifest): string[] {
  const served = new Set(manifest.files.map(({ path }) => path));

  return [
    ...(served.has(HomeFile.Path) ? [HomeLink.Alternate] : []),
    ...(served.has(SITEMAP_PATH) ? [HomeLink.Sitemap] : []),
  ];
}

export function withHomeLinks(origin: Response, links: string[]): Response {
  // Workaround: undici cancels an unlocked body when its Response is garbage-collected; piping locks it.
  const body = origin.body?.pipeThrough(new TransformStream()) ?? null;
  const response = new Response(body, origin);

  for (const link of links) {
    response.headers.append(HEADER.link, link);
  }

  response.headers.append(HEADER.vary, HomeLink.VaryAccept);

  return response;
}
