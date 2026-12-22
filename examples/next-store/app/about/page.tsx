import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { ContactDetails } from '../_components/contact-details';
import { pageTitle, site } from '../site';

export const metadata: Metadata = {
  title: pageTitle('About'),
  alternates: { canonical: '/about' },
};

export default function About() {
  return (
    <section>
      <AxgradeHead path={'/about'} />
      <h1>About {site.name}</h1>
      <p>{site.description}</p>
      <h2>Returns policy</h2>
      <p>
        Returns are accepted within 30 days of delivery, unused and with their
        tags. Refunds go back to the original payment method within 5 business
        days of the return reaching us. Return shipping is free in the US.
      </p>
      <h2>Contact</h2>
      <ContactDetails />
    </section>
  );
}
