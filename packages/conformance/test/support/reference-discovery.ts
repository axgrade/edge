import { SITEMAP_PATH } from '../../src/contract.js';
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
      (path === SITEMAP_PATH || !entry.contentType.startsWith(XML_MEDIA_TYPE)),
  );
}

export function isServableBody(path: string, body: string): boolean {
  const rest = body.replace(XML_DECLARATION, '');

  return (
    path !== SITEMAP_PATH ||
    (SITEMAP_ROOT.test(rest) && !MARKUP_DECLARATION.test(rest))
  );
}
