import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { site } from './site';

// Constraint: a prerendered page reads the AxGrade manifest when it is built, so an option changed later (WebMCP) reaches it
// only when the page is rendered again: once an hour, without a deploy.
export const revalidate = 3600;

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
          <p>
            <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> ·{' '}
            <a href="/developers">Developers</a>
          </p>
          {site.hasAgentFiles ? (
            // Visible to everyone: text-only fetchers drop <head>, and assistants mostly open URLs they have seen.
            <p>
              For AI agents: <a href="/llms.txt">llms.txt</a> ·{' '}
              <a href="/agents.md">agents.md</a>
            </p>
          ) : null}
          {site.isFictional ? (
            <p>A fictional store for testing AxGrade.</p>
          ) : null}
        </footer>
      </body>
    </html>
  );
}
