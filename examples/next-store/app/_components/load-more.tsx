'use client';

// "Load more" fetches the next page from /api/products and appends it. Without JavaScript the same element is a
// plain link to /catalog?page=N, which the server renders.
import { useState, type MouseEvent } from 'react';
import type { ProductPage } from '../merchandising';
import type { Product } from '../products';
import { ProductItem } from './product-item';

export function LoadMore({ nextPage }: { nextPage: number }) {
  const [loaded, setLoaded] = useState<Product[]>([]);
  const [next, setNext] = useState<number | null>(nextPage);
  const [isLoading, setLoading] = useState(false);

  const loadMore = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setLoading(true);
    const response = await fetch(`/api/products?page=${String(next)}`);
    const page = (await response.json()) as ProductPage;

    setLoaded((current) => [...current, ...page.products]);
    setNext(page.nextPage);
    setLoading(false);
  };

  return (
    <>
      {loaded.length > 0 ? (
        <ul>
          {loaded.map((product) => (
            <ProductItem key={product.slug} product={product} />
          ))}
        </ul>
      ) : null}
      {next === null ? null : (
        <p>
          <a href={`/catalog?page=${String(next)}`} onClick={loadMore}>
            {isLoading ? 'Loading…' : 'Load more'}
          </a>
        </p>
      )}
    </>
  );
}
