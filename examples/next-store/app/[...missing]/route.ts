// A friendly 404 for any unknown URL: markdown for an agent whose Accept ranks it above HTML, a short page otherwise.
import { site } from '../site';

const qualityOf = (accept: string, type: string): number => {
  const range = accept
    .split(',')
    .map((part) => part.trim().toLowerCase().split(';'))
    .find(([name]) => name.trim() === type);
  const q = range
    ?.slice(1)
    .find((parameter) => parameter.trim().startsWith('q='));

  return range === undefined ? 0 : Number(q?.trim().slice(2) ?? 1);
};

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (character) => `&#${String(character.charCodeAt(0))};`,
  );

const markdown = `# Page not found

There is no page at this address on ${site.name}. Start from one of these instead:

- [Home](${site.url}/)
- [Products](${site.url}/products)
- [About, contact and returns](${site.url}/about)
- [llms.txt](${site.url}/llms.txt) and [sitemap.xml](${site.url}/sitemap.xml) list every page.
`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found · ${escapeHtml(site.name)}</title><meta name="robots" content="noindex"></head><body style="font-family:system-ui,sans-serif;max-width:760px;margin:0 auto;padding:24px"><main><h1>Page not found</h1><p>There is no page at this address. Try the <a href="/">home page</a>, the <a href="/products">products</a> or <a href="/about">about us</a>.</p></main></body></html>`;

export function GET(request: Request): Response {
  const accept = request.headers.get('accept') ?? '';
  const isMarkdown =
    qualityOf(accept, 'text/markdown') > qualityOf(accept, 'text/html');

  return new Response(isMarkdown ? markdown : html, {
    status: 404,
    headers: {
      'content-type': isMarkdown
        ? 'text/markdown; charset=utf-8'
        : 'text/html; charset=utf-8',
      vary: 'Accept',
    },
  });
}
