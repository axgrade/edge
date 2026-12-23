import { DISCOVERY_FILE, HEADER, SITEMAP_PATH } from '../../src/contract.js';
import { sha256Hex } from '../../src/defaults.js';
import { ScannerUserAgent } from '../../src/enums/scanner-user-agent.enum.js';
import { WebMcpScript } from '../../src/enums/web-mcp-script.enum.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
} from '../../src/gateway-types.js';

const XML_MEDIA_TYPE = 'application/xml';
const XML_DECLARATION = /^<\?xml\s[^<>?]*\?>/;

const SITEMAP_ROOT =
  /^\s*<(?:urlset|sitemapindex)\s[^<>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/;

const MARKUP_DECLARATION = /<[?!]/;

export function discoveryFileAt(
  manifest: EdgeManifest,
  path: string,
): DiscoveryFileEntry | undefined {
  // Constraint: XML is listed only at /sitemap.xml; anywhere else the entry is dropped.
  return manifest.files.find(
    (entry) =>
      entry.path === path &&
      isListable(manifest, entry) &&
      (path === SITEMAP_PATH || !entry.contentType.startsWith(XML_MEDIA_TYPE)),
  );
}

function isListable(
  { webMcp }: EdgeManifest,
  { path }: DiscoveryFileEntry,
): boolean {
  // Constraint: the script is served only while webMcp names exactly its path.
  return path !== WebMcpScript.Path.valueOf() || webMcp?.scriptPath === path;
}

export function isLlmsTxt(path: string): boolean {
  return path === DISCOVERY_FILE.llmsTxt.path;
}

export function isScanner(headers: Headers): boolean {
  const userAgent = headers.get(HEADER.userAgent);

  return Object.values(ScannerUserAgent).some(
    (scanner) => scanner.valueOf() === userAgent,
  );
}

export function scriptResponse(request: Request, served: Response): Response {
  const etag = `"${sha256Hex(WebMcpScript.Body)}"`;
  const isUnchanged = request.headers.get(HEADER.ifNoneMatch) === etag;

  const response = new Response(isUnchanged ? null : served.body, {
    status: isUnchanged ? 304 : 200,
    headers: served.headers,
  });

  response.headers.set(HEADER.etag, etag);
  response.headers.set(HEADER.cacheControl, WebMcpScript.CacheControl);

  return response;
}

export function isServableBody(path: string, body: string): boolean {
  const rest = body.replace(XML_DECLARATION, '');

  return (
    path !== SITEMAP_PATH ||
    (SITEMAP_ROOT.test(rest) && !MARKUP_DECLARATION.test(rest))
  );
}
