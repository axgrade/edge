// Pins where each page's data lives in the served HTML, so the rendering modes the README documents cannot drift.
// Run with `pnpm test` in this folder: it builds the store, serves it with `next start` and fetches every route.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const READY_ATTEMPTS = 100;
const READY_DELAY_MS = 200;

let server;
let origin;

const freePort = async () => {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();

  return port;
};

const waitUntilReady = async () => {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
    try {
      await fetch(`${origin}/about`);
      return;
    } catch {
      await delay(READY_DELAY_MS);
    }
  }
  throw new Error('next start did not answer');
};

const get = async (path) => {
  const response = await fetch(`${origin}${path}`);
  assert.equal(response.status, 200, path);

  return response;
};

// The served document as it arrives, framework payload scripts included.
const rawHtml = async (path) => (await get(path)).text();

// What a crawler that does not run JavaScript sees: the markup outside every <script> element, in any case.
// A plain scan, not a sanitizer: the HTML is the store's own, and anything after an unclosed script is left out.
const outsideScripts = (html) => {
  const lower = html.toLowerCase();
  const parts = [];
  let cursor = 0;

  for (;;) {
    const open = lower.indexOf('<script', cursor);

    if (open === -1) return [...parts, html.slice(cursor)].join('');
    parts.push(html.slice(cursor, open));
    const closeTag = lower.indexOf('</script', open);
    const closeEnd = closeTag === -1 ? -1 : lower.indexOf('>', closeTag);

    if (closeEnd === -1) return parts.join('');
    cursor = closeEnd + 1;
  }
};

const visibleHtml = async (path) => outsideScripts(await rawHtml(path));

// The text between the tags: what follows the `>` of each one, React's empty comments included.
const textOf = (html) =>
  html
    .split('<')
    .map((part) => part.slice(part.indexOf('>') + 1))
    .join('');

const visibleText = async (path) => textOf(await visibleHtml(path));

const structuredData = async (path) => {
  const [, json] = (await rawHtml(path)).match(
    /<script type="application\/ld\+json">(.*?)<\/script>/,
  );

  return JSON.parse(json)['@graph'];
};

const nodeOf = (graph, type) => graph.find((node) => node['@type'] === type);

const productPaths = async () => {
  const { products } = await (await get('/products.json')).json();

  return products.map(({ url }) => url);
};

before(async () => {
  const port = await freePort();
  origin = `http://127.0.0.1:${String(port)}`;
  server = spawn('next', ['start', '-p', String(port), '-H', '127.0.0.1'], {
    stdio: 'ignore',
    env: { ...process.env, AXGRADE_EDGE_KEY: '' },
  });
  await waitUntilReady();
});

after(() => {
  server.kill();
});

describe('static pages keep their data in the HTML', () => {
  it('lists every product with its price on the home page', async () => {
    const html = await visibleHtml('/');

    assert.match(html, /Trail Runner Backpack<\/a>:.*\$89\.00/);
    assert.match(html, /Granite Daypack 18/);
    assert.match(await rawHtml('/'), /application\/ld\+json/);
  });

  it('links no agent file while the edge is off, since it would answer 404', async () => {
    assert.doesNotMatch(await visibleHtml('/'), /href="\/llms\.txt"/);
  });

  it('links the home page to every shop page', async () => {
    const html = await visibleHtml('/');

    for (const path of ['/collections', '/deals', '/gift-guide', '/catalog']) {
      assert.match(html, new RegExp(`href="${path}"`));
    }
  });
});

describe('/collections/[slug]: rendered on the server for every request', () => {
  it('serves the products in the HTML, without JSON-LD or caching', async () => {
    const response = await get('/collections/camping');
    const html = await response.text();

    assert.match(html, /Basecamp Tent 2P/);
    assert.match(html, /Ember Camp Stove<\/a>.*\$59\.00/);
    assert.doesNotMatch(html, /Trail Runner Backpack/);
    assert.doesNotMatch(html, /application\/ld\+json/);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  });

  it('lists the collections on the index', async () => {
    assert.match(
      await visibleHtml('/collections'),
      /href="\/collections\/rain-ready"/,
    );
  });
});

describe('/deals: rendered in the browser from /api/deals', () => {
  it('serves only the loading state in the HTML', async () => {
    const html = await rawHtml('/deals');

    assert.match(html, /Loading deals…/);
    assert.doesNotMatch(html, /Summit Down Jacket|\$199\.00/);
  });

  it('answers the deals as JSON', async () => {
    const { deals } = await (await get('/api/deals')).json();

    assert.deepEqual(
      deals.map(({ slug, salePrice }) => [slug, salePrice.amount]),
      [
        ['summit-down-jacket', 199],
        ['ember-camp-stove', 45],
        ['granite-daypack-18', 55],
      ],
    );
  });
});

describe('/gift-guide: data only in the React Server Components payload', () => {
  it('keeps the picks out of the markup but in the flight payload', async () => {
    const note =
      'For the friend who swears coffee tastes better at the trailhead.';
    const raw = await rawHtml('/gift-guide');
    const visible = outsideScripts(raw);

    assert.doesNotMatch(visible, /Ember Camp Stove|swears coffee/);
    assert.ok(raw.includes('self.__next_f.push'));
    assert.ok(raw.includes(note));
  });
});

describe('/catalog: six products in the HTML, the rest on "Load more"', () => {
  it('renders the first page and a plain link to the next one', async () => {
    const html = await visibleHtml('/catalog');

    assert.match(html, /Trail Runner Backpack/);
    assert.match(html, /Basecamp Tent 2P/);
    assert.doesNotMatch(html, /Trailhead Rain Shell|Granite Daypack 18/);
    assert.match(html, /href="\/catalog\?page=2"/);
  });

  it('renders the second page on the server for the link fallback', async () => {
    const html = await visibleHtml('/catalog?page=2');

    assert.match(html, /Trailhead Rain Shell/);
    assert.match(html, /Granite Daypack 18/);
    assert.doesNotMatch(html, /Trail Runner Backpack|Load more/);
  });

  it('answers the next page as JSON', async () => {
    const page = await (await get('/api/products?page=2')).json();

    assert.equal(page.products.length, 4);
    assert.equal(page.nextPage, null);
  });
});

describe('/products/[slug]: everything in the HTML, with matching JSON-LD', () => {
  it('serves the sale price, sizes, rating and reviews without JavaScript', async () => {
    const text = await visibleText('/products/summit-down-jacket');

    assert.match(text, /\$199\.00 on sale, was \$249\.00 · In stock/);
    assert.match(text, /L: sold out/);
    assert.match(text, /Rated 5\.0 out of 5 by 1 customer\./);
    assert.match(text, /Warm at the summit at dawn \(5\/5\)/);
    assert.match(text, /Priya K\./);
    assert.doesNotMatch(text, /Loading/);
  });

  it('gives every product an Offer with the price and stock the page shows', async () => {
    const paths = await productPaths();

    assert.equal(paths.length, 10);
    await Promise.all(
      paths.map(async (path) => {
        const { offers } = nodeOf(await structuredData(path), 'Product');
        const text = await visibleText(path);
        const stock = offers.availability.endsWith('/InStock')
          ? 'In stock'
          : 'Out of stock';

        assert.equal(offers.priceCurrency, 'USD', path);
        assert.ok(offers.url.endsWith(path), path);
        assert.equal(text.match(/\$(\d+\.\d{2})/)[1], offers.price, path);
        assert.ok(text.includes(` · ${stock}`), path);
      }),
    );
  });

  it('gives every product enough text to stand alone, with no other price on it', async () => {
    const { products } = await (await get('/products.json')).json();
    const texts = await Promise.all(
      products.map(async ({ url }) => {
        const html = await visibleHtml(url);

        return html.slice(html.indexOf('<article'), html.indexOf('</article'));
      }),
    );

    texts.forEach((html, index) => {
      const { name, slug, url } = products[index];
      const text = textOf(html);

      assert.ok(text.length > 500, `${slug}: ${String(text.length)}`);
      assert.match(text, /Returns are accepted within 30 days/, slug);
      assert.ok(html.includes('href="/collections/'), slug);
      assert.ok(!html.includes(`href="${url}"`), slug);
      assert.ok(text.match(/\$\d/g).length <= 2, `${name} shows other prices`);
    });
  });

  it('links the store by @id and names the way to the page', async () => {
    const graph = await structuredData('/products/summit-down-jacket');
    const product = nodeOf(graph, 'Product');
    const store = { '@id': nodeOf(graph, 'Organization')['@id'] };

    assert.deepEqual(product.brand, store);
    assert.deepEqual(product.offers.seller, store);
    assert.deepEqual(
      nodeOf(graph, 'BreadcrumbList').itemListElement.map(({ name }) => name),
      ['Northwind Outfitters', 'Products', 'Summit Down Jacket'],
    );
  });

  it('shows the sample reviews on the page and never marks them up as real ones', async () => {
    const tent = nodeOf(
      await structuredData('/products/basecamp-tent-2p'),
      'Product',
    );

    assert.equal(tent.aggregateRating, undefined);
    assert.equal(tent.review, undefined);
    assert.match(
      await visibleText('/products/basecamp-tent-2p'),
      /Rated 3\.5 out of 5 by 2 customers\./,
    );
  });

  it('answers the extras as JSON, different for each product', async () => {
    const jacket = await (
      await get('/api/products/summit-down-jacket/details')
    ).json();
    const poles = await (
      await get('/api/products/ridge-trekking-poles/details')
    ).json();

    assert.equal(jacket.salePrice.amount, 199);
    assert.equal(jacket.reviews.length, 1);
    assert.equal(jacket.sizes.length, 4);
    assert.deepEqual(poles, {
      salePrice: null,
      rating: null,
      reviews: [],
      sizes: [],
    });
  });
});

describe('/api: every failure answers the same JSON error', () => {
  for (const [path, status] of [
    ['/api/products?page=0', 400],
    ['/api/products?page=abc', 400],
    ['/api/products?page=1.5', 400],
    ['/api/products?page=', 400],
    ['/api/products?page=99', 404],
    ['/api/products/no-such-product/details', 404],
    ['/api/products/summit-down-jacket', 404],
    ['/api/no-such-route', 404],
  ]) {
    it(`${path} answers ${String(status)}`, async () => {
      const response = await fetch(`${origin}${path}`);
      const body = await response.json();

      assert.equal(response.status, status);
      assert.deepEqual(Object.keys(body), ['error']);
      assert.equal(typeof body.error, 'string');
    });
  }
});

describe('/contact, /privacy and /developers', () => {
  it('are linked from the footer, and /developers from the home page too', async () => {
    const about = await visibleHtml('/about');
    const home = await visibleHtml('/');

    for (const path of ['/contact', '/privacy', '/developers']) {
      assert.match(about, new RegExp(`href="${path}"`));
    }
    assert.equal(home.split('href="/developers"').length - 1, 2);
  });

  it('keep their text in the HTML', async () => {
    assert.match(await visibleText('/contact'), /support@example\.com/);
    assert.match(await visibleText('/privacy'), /no checkout and no forms/);
  });

  it('document only routes that answer, and no agent feature while the edge is off', async () => {
    const html = await visibleHtml('/developers');
    const documented = [
      ...html.matchAll(/curl (?:&#x27;)?http:\/\/localhost:3000(\/[^\s&<]+)/g),
    ].map(([, path]) => path);

    assert.deepEqual(documented, [
      '/api/products?page=2',
      '/api/products/summit-down-jacket/details',
      '/api/deals',
    ]);
    await Promise.all(documented.map(get));
    assert.doesNotMatch(html, /\/mcp|openapi\.json|llms\.txt/);
    assert.doesNotMatch(await visibleText('/privacy'), /AxGrade to serve/);
  });
});

describe('/pricing.md', () => {
  it('lists every product once, with the sale price as the price', async () => {
    const response = await get('/pricing.md');
    const text = await response.text();
    const { products } = await (await get('/products.json')).json();

    assert.match(response.headers.get('content-type'), /^text\/markdown/);

    for (const { slug } of products) {
      assert.equal(text.split(`/products/${slug})`).length - 1, 1, slug);
    }

    assert.match(
      text,
      /Summit Down Jacket\]\(\S+\) \| apparel \| \$199\.00 \| \$249\.00 \| In stock/,
    );
    assert.match(
      text,
      /Alpine Wool Socks\]\(\S+\) \| apparel \| \$24\.00 \| {2}\| In stock/,
    );
  });
});

describe("/sitemap.xml: the store's own sitemap", () => {
  it('lists the shop pages next to the existing ones', async () => {
    const xml = await rawHtml('/sitemap.xml');

    for (const path of [
      '/about',
      '/products/basecamp-tent-2p',
      '/catalog',
      '/collections/day-hiking',
      '/deals',
      '/gift-guide',
      '/contact',
      '/privacy',
      '/developers',
    ]) {
      assert.match(xml, new RegExp(`<loc>[^<]*${path}</loc>`));
    }
  });
});
