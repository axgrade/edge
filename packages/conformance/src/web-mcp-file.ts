import { GATEWAY_PATH } from './contract.js';
import { BUSINESS_SLUG } from './defaults.js';
import { WebMcpScript } from './enums/web-mcp-script.enum.js';
import { publicFiles } from './fixture-text.js';
import { type PublicFile } from './gateway-types.js';

// Constraint: off by default, so the default manifest never lists it; a WebMCP case adds it.
export const WEBMCP_FILE: PublicFile = {
  path: WebMcpScript.Path,
  route: `${GATEWAY_PATH.agentSurface}${BUSINESS_SLUG}/${WebMcpScript.FileName}`,
  contentType: WebMcpScript.ContentType,
  body: WebMcpScript.Body,
};

export function servedFiles(): PublicFile[] {
  return [...publicFiles(), WEBMCP_FILE];
}
