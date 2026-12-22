import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { ContactDetails } from '../_components/contact-details';
import { pageTitle, site } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Contact'),
  description: `How to reach ${site.name}: support email, hours and address.`,
  alternates: { canonical: '/contact' },
};

export default function Contact() {
  return (
    <section>
      <AxgradeHead path={'/contact'} />
      <h1>Contact {site.name}</h1>
      <ContactDetails />
      <p>
        For returns, see the <a href="/about">returns policy</a>. For what this
        site records, see the <a href="/privacy">privacy page</a>.
      </p>
    </section>
  );
}
