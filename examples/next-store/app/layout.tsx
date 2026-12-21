import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { site } from './site';

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: site.name,
  description: site.description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: site.name,
    title: site.name,
    description: site.description,
    url: '/',
    images: [{ url: site.logo, alt: site.name }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          maxWidth: 760,
          margin: '0 auto',
          padding: 24,
        }}
      >
        <header>
          <nav
            aria-label="Main"
            style={{ display: 'flex', gap: 16, marginBottom: 32 }}
          >
            <a href="/">{site.name}</a>
            <a href="/products">Products</a>
            <a href="/collections">Collections</a>
            <a href="/deals">Deals</a>
            <a href="/gift-guide">Gift guide</a>
            <a href="/about">About</a>
          </nav>
        </header>
        <main>{children}</main>
        <footer style={{ marginTop: 48, fontSize: 13, color: '#666' }}>
          <p>
            {site.name} · <a href={`mailto:${site.email}`}>{site.email}</a>
          </p>
          {site.isFictional ? (
            <p>A fictional store for testing AxGrade.</p>
          ) : null}
        </footer>
      </body>
    </html>
  );
}
