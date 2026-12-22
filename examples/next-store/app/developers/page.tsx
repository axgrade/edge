import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { PAGE_SIZE } from '../merchandising';
import { pageTitle, site } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Developers'),
  description: `The read-only JSON API of ${site.name}: products, product details and deals.`,
  alternates: { canonical: '/developers' },
};

const MCP_EXAMPLE = `curl -X POST ${site.url}/mcp \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1.0.0"}}}'`;

function Example({ children }: { children: string }) {
  return (
    <pre style={{ overflowX: 'auto' }}>
      <code>{children}</code>
    </pre>
  );
}

export default function Developers() {
  return (
    <section>
      <AxgradeHead path={'/developers'} />
      <h1>Developers</h1>
      <p>
        The catalog is available as JSON. The API is read-only, answers{' '}
        <code>GET</code> and needs no key. A price is an object with an{' '}
        <code>amount</code> and a <code>currency</code>.
      </p>
      <h2>List products</h2>
      <p>
        <code>/api/products</code> returns <code>products</code>,{' '}
        <code>page</code> and <code>nextPage</code>, {PAGE_SIZE} products at a
        time. Ask for <code>?page=</code> with the value of{' '}
        <code>nextPage</code> until it is <code>null</code>. Here{' '}
        <code>price</code> is the regular price; sale prices are in the two
        routes below.
      </p>
      <Example>{`curl '${site.url}/api/products?page=2'`}</Example>
      <h2>Product details</h2>
      <p>
        <code>/api/products/&lt;slug&gt;/details</code> returns{' '}
        <code>salePrice</code> and <code>rating</code> (each <code>null</code>{' '}
        when there is none), <code>reviews</code>, and <code>sizes</code> with
        their stock. The slug comes from the product list.
      </p>
      <Example>{`curl ${site.url}/api/products/summit-down-jacket/details`}</Example>
      <h2>Deals</h2>
      <p>
        <code>/api/deals</code> returns <code>deals</code>: every product on
        sale, with its regular <code>price</code> and its <code>salePrice</code>
        .
      </p>
      <Example>{`curl ${site.url}/api/deals`}</Example>
      <h2>Errors</h2>
      <p>
        A failed request answers <code>{'{ "error": "<message>" }'}</code>:
        status 400 when <code>page</code> is not a whole number from 1 up, and
        404 for a page past the last one, an unknown product or an unknown API
        route.
      </p>
      {site.hasAgentFiles ? (
        <>
          <h2>For AI agents</h2>
          <ul>
            <li>
              <a href="/llms.txt">/llms.txt</a>: an index of the site for
              language models.
            </li>
            <li>
              <a href="/openapi.json">/openapi.json</a>: an OpenAPI description.
            </li>
            <li>
              <code>/mcp</code>: an MCP server over Streamable HTTP. Start with{' '}
              <code>initialize</code>; it then lists its own tools.
            </li>
          </ul>
          <Example>{`curl ${site.url}/llms.txt`}</Example>
          <Example>{`curl ${site.url}/openapi.json`}</Example>
          <Example>{MCP_EXAMPLE}</Example>
        </>
      ) : null}
    </section>
  );
}
