// Where a product sits in the store: its collections, what goes with it and how to return it.
// No price of another product here, so the page states exactly one product's price.
import { collectionsOf, relatedProducts } from '../merchandising';
import type { Product } from '../products';
import { ReturnsPolicy } from './returns-policy';

export function ProductContext({ product }: { product: Product }) {
  const collections = collectionsOf(product);
  const related = relatedProducts(product);

  return (
    <>
      {collections.length > 0 ? (
        <section>
          <h2>Collections</h2>
          <ul>
            {collections.map(({ slug, name, description }) => (
              <li key={slug}>
                <a href={`/collections/${slug}`}>{name}</a>: {description}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {related.length > 0 ? (
        <section>
          <h2>Goes well with</h2>
          <ul>
            {related.map(({ slug, url, name, description }) => (
              <li key={slug}>
                <a href={url}>{name}</a>: {description}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2>Returns</h2>
        <ReturnsPolicy />
      </section>
    </>
  );
}
