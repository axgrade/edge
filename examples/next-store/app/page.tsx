import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { formatPrice } from './price';
import { products } from './products';
import { site, structuredData } from './site';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default function Home() {
  return (
    <>
      <AxgradeHead path={'/'} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: structuredData() }}
      />
      <section>
        <h1>{site.name}: gear for the trail ahead</h1>
        <p>{site.description}</p>
        <p>
          We sell {products.length} products across backpacks, apparel and
          shelter. Every item lists its price, stock and what it is for, so you
          can compare without opening ten tabs. Orders over $100 ship free in
          the US, and returns are accepted within 30 days of delivery.
        </p>
      </section>
      <section>
        <h2>Products</h2>
        <ul>
          {products.map((product) => (
            <li key={product.slug}>
              <a href={product.url}>{product.name}</a>:{' '}
              {formatPrice(product.price)}
              {product.inStock ? '' : ' (out of stock)'}. {product.description}
            </li>
          ))}
        </ul>
        <p>
          <a href="/products">See the full catalog</a>
        </p>
      </section>
      <section>
        <h2>Shop</h2>
        <ul>
          <li>
            <a href="/collections">Collections</a>: day hiking, camping and
            rainy days.
          </li>
          <li>
            <a href="/deals">Deals</a>: gear on sale this week.
          </li>
          <li>
            <a href="/gift-guide">Gift guide</a>: our picks for the hikers in
            your life.
          </li>
          <li>
            <a href="/catalog">Browse the catalog</a> a page at a time.
          </li>
          <li>
            <a href="/developers">Developers</a>: the catalog as a JSON API.
          </li>
        </ul>
      </section>
      <section>
        <h2>Shipping and returns</h2>
        <p>
          Orders leave our warehouse within two business days. Unused items with
          their tags can be returned within 30 days of delivery for a full
          refund; see <a href="/about">about us</a> for the full policy.
        </p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Write to <a href={`mailto:${site.email}`}>{site.email}</a>, Monday to
          Friday, 9:00 to 17:00. Our store is at {site.address.street},{' '}
          {site.address.locality}, {site.address.region}{' '}
          {site.address.postalCode}, {site.address.country}.
        </p>
      </section>
    </>
  );
}
