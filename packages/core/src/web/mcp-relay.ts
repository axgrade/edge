import { HEADER, HTTP_METHOD, NOSNIFF } from '../contract.js';
import { MCP_PATH } from '../discovery-paths.js';
import { McpMethod } from '../enums/mcp-method.enum.js';
import { McpRequestHeader } from '../enums/mcp-request-header.enum.js';
import { McpResponseHeader } from '../enums/mcp-response-header.enum.js';
import { headerText } from './headers.js';

// Constraint: MCP Streamable HTTP (2025-06-18) on the customer origin, relayed to the manifest's fixed mcpUrl.
const MCP_METHODS = new Set<string>(Object.values(McpMethod));
// Constraint: RFC 6750 — a Bearer token, the only Authorization the MCP server gets.
const MCP_BEARER = /^Bearer\s/i;
const upstreamResponses = new WeakMap<ReadableStream, Response>();

export function isMcpRequest(request: Request): boolean {
  return new URL(request.url).pathname === MCP_PATH;
}

export function isMcpMethod(method: string): boolean {
  return MCP_METHODS.has(method);
}

export function isOutsideMcp(method: string): boolean {
  // Constraint: HEAD /mcp is never relayed, only answered by the origin and reported.
  return !MCP_METHODS.has(method) && method !== HTTP_METHOD.head;
}

function copied(from: Headers, names: readonly string[]): Headers {
  const headers = new Headers();

  for (const name of names) {
    const header = from.get(name);

    if (header !== null) {
      headers.set(name, header);
    }
  }

  return headers;
}

export function mcpRequestHeaders(from: Headers): Headers {
  const headers = copied(from, Object.values(McpRequestHeader));
  const authorization = headerText(from, HEADER.authorization);

  // Constraint: only the agent's Bearer token for the MCP server; the site's Basic or other credentials stay home.
  if (MCP_BEARER.test(authorization)) {
    headers.set(HEADER.authorization, authorization);
  }

  return headers;
}

export async function mcpResponse(
  upstream: Response,
  installationId: string,
): Promise<Response | undefined> {
  const { body, status } = upstream;

  // Constraint: a 5xx from an unreachable or down MCP server leaves the origin's 404.
  if (status >= 500) {
    await body?.cancel();

    return undefined;
  }

  const headers = copied(upstream.headers, Object.values(McpResponseHeader));

  headers.set(HEADER.contentTypeOptions, NOSNIFF);
  // Constraint: tells the backend this installation answers /mcp on the customer origin (same-origin MCP discovery).
  headers.set(HEADER.installation, installationId);

  // Workaround: Undici can cancel an unread body when its fetch Response is collected.
  if (body !== null) {
    upstreamResponses.set(body, upstream);
  }

  return new Response(body, { status, headers });
}
