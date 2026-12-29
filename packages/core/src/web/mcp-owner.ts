import { HTTP_METHOD } from '../contract.js';
import { OriginStatus } from '../enums/origin-report.enum.js';
import { type EdgeContext } from '../ports.js';

export interface McpVisit {
  request: Request;
  context: EdgeContext;
}

export async function mcpOwnerOf(
  origin: Response,
  { request, context }: McpVisit,
): Promise<OriginStatus | undefined> {
  let { status } = origin;

  if (status === 405) {
    // Constraint: an MCP server may refuse GET and DELETE, and a static host refuses DELETE, so only a refused POST tells who owns /mcp.
    if (request.method !== HTTP_METHOD.post) {
      return undefined;
    }

    // Constraint: a static host refuses every POST; only a HEAD that finds nothing frees the path, so a site's own server or page is never replaced.
    ({ status } = await context
      .next(new Request(request.url, { method: HTTP_METHOD.head }))
      .catch(() => origin));
  }

  return status === 404 ? OriginStatus.Served : OriginStatus.OriginOwned;
}
