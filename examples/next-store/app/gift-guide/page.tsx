import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { GiftGuide } from '../_components/gift-guide';
import { giftPicks } from '../merchandising';
import { pageTitle } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Gift guide'),
  description: 'Our team picks for the hikers and campers in your life.',
  alternates: { canonical: '/gift-guide' },
};

export default function GiftGuidePage() {
  return (
    <section>
      <AxgradeHead path={'/gift-guide'} />
      <h1>Gift guide</h1>
      <GiftGuide picks={giftPicks()} />
    </section>
  );
}
