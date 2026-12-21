'use client';

// The picks arrive as props in the page's React Server Components payload and are drawn only once the page
// hydrates (the layout depends on the viewport), so the served HTML shows no pick until JavaScript runs.
import { useEffect, useState } from 'react';
import type { GiftPick } from '../merchandising';
import { formatPrice } from '../price';

export function GiftGuide({ picks }: { picks: GiftPick[] }) {
  const [isHydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  if (!isHydrated) return <div aria-busy="true" style={{ minHeight: 240 }} />;

  return (
    <ol>
      {picks.map(({ product, note }) => (
        <li key={product.slug}>
          <h2>
            <a href={product.url}>{product.name}</a>
          </h2>
          <p>
            {formatPrice(product.price)}. {note}
          </p>
        </li>
      ))}
    </ol>
  );
}
