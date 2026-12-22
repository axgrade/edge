import { NO_TEXT } from '../contract.js';
import { SITEMAP_PATH } from '../discovery-paths.js';

// Constraint: sitemaps.org protocol 0.9 — an optional XML declaration, then a urlset or sitemapindex root in its
// namespace. No other processing instruction (an xml-stylesheet runs XSLT) and no DOCTYPE or ENTITY, so no `<?` or `<!`.
const DECLARATION = /^<\?xml\s[^<>?]*\?>/;

const ROOT =
  /^\s*<(?:urlset|sitemapindex)(?:\s[^<>]*)?\sxmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/;

const MARKUP = /<[?!]/;

export function isSitemapXml(body: string): boolean {
  const rest = body.replace(DECLARATION, NO_TEXT);

  return ROOT.test(rest) && !MARKUP.test(rest);
}

export function discoveryBodyOf(
  path: string,
  text: string,
): string | undefined {
  return path !== SITEMAP_PATH || isSitemapXml(text) ? text : undefined;
}
