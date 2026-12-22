import { describe, expect, it } from 'vitest';
import { parseManifest } from '../src/web/gateway-input.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

const SITEMAP_PATH = '/sitemap.xml';
const SITEMAP_ROUTE = '/v1/agent-surface/acme-shop/sitemap.xml';
const SITEMAP_URL = `https://mcp.acme.test${SITEMAP_ROUTE}`;
const XML_TYPE = 'application/xml; charset=utf-8';
const NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

const URLSET = `${DECLARATION}\n<urlset xmlns="${NAMESPACE}"><url><loc>https://acme.test/</loc></url></urlset>\n`;

function sitemapEntry(path: string, contentType: string) {
  return { path, url: SITEMAP_URL, contentType };
}

function sitemapGateway(body: string): FakeGateway {
  const gateway = servingGateway(
    manifestFixture({ files: [sitemapEntry(SITEMAP_PATH, XML_TYPE)] }),
  );

  gateway.answerWith(SITEMAP_ROUTE, () =>
    Promise.resolve(
      new Response(body, { headers: { 'content-type': XML_TYPE } }),
    ),
  );

  return gateway;
}

function originNotFound(): Promise<Response> {
  return Promise.resolve(new Response(ORIGIN_HTML, { status: 404 }));
}

async function visitSitemap(body: string): Promise<Response> {
  const harness = createHarness(sitemapGateway(body));

  return harness.handler.handle(siteRequest(SITEMAP_PATH), {
    next: originNotFound,
  });
}

function typesKept(path: string, contentTypes: string[]): string[] | undefined {
  const manifest = parseManifest(
    JSON.stringify(
      manifestFixture({
        files: contentTypes.map((type) => sitemapEntry(path, type)),
      }),
    ),
  );

  return manifest?.files.map(({ contentType }) => contentType);
}

describe('sitemap.xml', () => {
  it('serves the gateway sitemap as XML on an origin 404, hardened', async () => {
    const response = await visitSitemap(URLSET);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(URLSET);
    expect(response.headers.get('content-type')).toBe(XML_TYPE);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');

    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'none'; sandbox",
    );
  });

  it('serves a sitemap index without a declaration', async () => {
    const index = `<sitemapindex xmlns='${NAMESPACE}'><sitemap><loc>https://acme.test/a.xml</loc></sitemap></sitemapindex>`;

    expect(await (await visitSitemap(index)).text()).toBe(index);
  });

  it("lets the origin's own sitemap win, downloading ours at most once while it is valid", async () => {
    const gateway = sitemapGateway(URLSET);
    const harness = createHarness(gateway);

    await expectOriginAnswer(await harness.serve(siteRequest(SITEMAP_PATH)));
    await expectOriginAnswer(await harness.serve(siteRequest(SITEMAP_PATH)));

    expect(
      gateway.calledPaths().filter((path) => path === SITEMAP_ROUTE),
    ).toHaveLength(1);
  });

  it('accepts application/xml only at /sitemap.xml', () => {
    expect(
      typesKept(SITEMAP_PATH, [
        'application/xml',
        'Application/XML; charset=UTF-8',
        'text/xml',
        'application/xhtml+xml',
        'application/xml; charset=utf-16',
        'application/xml\r\nX-Injected: 1',
      ]),
    ).toEqual([XML_TYPE, XML_TYPE]);

    expect(
      typesKept('/llms.txt', ['application/xml', XML_TYPE, 'text/plain']),
    ).toEqual(['text/plain; charset=utf-8']);
  });

  it.each([
    [
      'an xml-stylesheet',
      `${DECLARATION}<?xml-stylesheet type="text/xsl" href="/x.xsl"?><urlset xmlns="${NAMESPACE}"></urlset>`,
    ],
    [
      'an xml-stylesheet posing as the declaration',
      `<?xml-stylesheet href="/x.xsl"?><urlset xmlns="${NAMESPACE}"></urlset>`,
    ],
    [
      'a processing instruction inside the root',
      `<urlset xmlns="${NAMESPACE}"><?php echo 1 ?></urlset>`,
    ],
    [
      'a DOCTYPE',
      `${DECLARATION}<!DOCTYPE urlset><urlset xmlns="${NAMESPACE}"></urlset>`,
    ],
    ['an ENTITY', `<urlset xmlns="${NAMESPACE}"><!ENTITY x "y"></urlset>`],
    ['an HTML root', `${DECLARATION}<html><script>alert(1)</script></html>`],
    [
      'a root in another namespace',
      '<urlset xmlns="http://www.w3.org/1999/xhtml"></urlset>',
    ],
    [
      'a namespace on a child only',
      `<urlset><url xmlns="${NAMESPACE}"/></urlset>`,
    ],
    [
      'text before the declaration',
      ` ${DECLARATION}<urlset xmlns="${NAMESPACE}"></urlset>`,
    ],
  ])("keeps the origin's 404 for a body with %s", async (_case, body) => {
    const response = await visitSitemap(body);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
