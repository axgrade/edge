'use client';

// Sale price, reviews and stock per size, fetched once the product page has loaded.
import { useEffect, useState } from 'react';
import type { ProductDetails } from '../merchandising';
import { formatPrice } from '../price';

export function ProductExtras({ slug }: { slug: string }) {
  const [details, setDetails] = useState<ProductDetails | null>(null);

  useEffect(() => {
    fetch(`/api/products/${slug}/details`)
      .then((response) => response.json() as Promise<ProductDetails>)
      .then(setDetails)
      .catch(() => {
        setDetails(null);
      });
  }, [slug]);

  if (!details) return <p aria-busy="true">Loading reviews and sizes…</p>;

  return (
    <>
      {details.salePrice ? (
        <p>
          On sale: <strong>{formatPrice(details.salePrice)}</strong>
        </p>
      ) : null}
      {details.sizes.length > 0 ? (
        <section>
          <h2>Sizes</h2>
          <ul>
            {details.sizes.map(({ size, inStock }) => (
              <li key={size}>
                {size}: {inStock ? 'in stock' : 'sold out'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2>Reviews</h2>
        {details.rating === null ? (
          <p>No reviews yet.</p>
        ) : (
          <>
            <p>
              Rated {details.rating.toFixed(1)} out of 5 by{' '}
              {details.reviews.length}{' '}
              {details.reviews.length === 1 ? 'customer' : 'customers'}.
            </p>
            {details.reviews.map((review) => (
              <blockquote key={review.author}>
                <p>
                  <strong>{review.title}</strong> ({review.rating}/5)
                </p>
                <p>{review.body}</p>
                <footer>{review.author}</footer>
              </blockquote>
            ))}
          </>
        )}
      </section>
    </>
  );
}
