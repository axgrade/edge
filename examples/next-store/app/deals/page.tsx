import type { Metadata } from 'next';
import { DealsList } from '../_components/deals-list';
import { pageTitle } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Deals'),
  description: 'Gear on sale this week, while stock lasts.',
  alternates: { canonical: '/deals' },
};

export default function Deals() {
  return (
    <section>
      <h1>Deals</h1>
      <p>Gear on sale this week, while stock lasts.</p>
      <DealsList />
    </section>
  );
}
