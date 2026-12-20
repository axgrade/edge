import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'About · Northwind Outfitters' };

export default function About() {
  return (
    <section>
      <h1>About us</h1>
      <p>
        Northwind Outfitters is a fictional outdoor store. Returns are accepted within 30 days of delivery, unused and
        with tags.
      </p>
      <p>Support: support@example.com, Monday to Friday, 9:00 to 17:00 (US Eastern).</p>
    </section>
  );
}
