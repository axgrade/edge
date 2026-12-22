import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { ContactDetails } from '../_components/contact-details';
import { ReturnsPolicy } from '../_components/returns-policy';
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
      <ReturnsPolicy />
      <h2>Contact</h2>
      <ContactDetails />
    </section>
  );
}
