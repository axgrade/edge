'use client';

// The deals load in the browser from /api/deals, so the page's HTML carries only the loading state.
import { useEffect, useState } from 'react';
import type { Deal } from '../merchandising';
import { formatPrice } from '../price';

type DealsState = 'loading' | 'failed' | Deal[];

export function DealsList() {
  const [state, setState] = useState<DealsState>('loading');

  useEffect(() => {
    fetch('/api/deals')
      .then((response) => response.json() as Promise<{ deals: Deal[] }>)
      .then(({ deals }) => {
        setState(deals);
      })
      .catch(() => {
        setState('failed');
      });
  }, []);

  if (state === 'loading') return <p aria-busy="true">Loading deals…</p>;
  if (state === 'failed')
    return <p>Deals are unavailable right now. Please try again later.</p>;

  return (
    <ul>
      {state.map((deal) => (
        <li key={deal.slug}>
          <a href={deal.url}>{deal.name}</a>:{' '}
          <strong>{formatPrice(deal.salePrice)}</strong>{' '}
          <s>{formatPrice(deal.price)}</s>. {deal.description}
        </li>
      ))}
    </ul>
  );
}
