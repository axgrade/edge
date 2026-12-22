import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { collections } from '../merchandising';
import { pageTitle } from '../site';

// Rendered on the server for every request, like the collection pages it links to.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: pageTitle('Collections'),
  description: 'Gear grouped by trip: day hiking, camping and rainy days.',
  alternates: { canonical: '/collections' },
};

export default function Collections() {
  return (
    <section>
      <AxgradeHead path={'/collections'} />
      <h1>Collections</h1>
      <ul>
        {collections.map((collection) => (
          <li key={collection.slug}>
            <a href={`/collections/${collection.slug}`}>{collection.name}</a>:{' '}
            {collection.description}
          </li>
        ))}
      </ul>
    </section>
  );
}
