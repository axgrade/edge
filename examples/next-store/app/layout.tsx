import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Northwind Outfitters',
  description: 'Outdoor gear for day hikes and long trails. A fictional store.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 760, margin: '0 auto', padding: 24 }}>
        <nav style={{ display: 'flex', gap: 16, marginBottom: 32 }}>
          <a href="/">Northwind Outfitters</a>
          <a href="/products">Products</a>
          <a href="/about">About</a>
        </nav>
        <main>{children}</main>
        <footer style={{ marginTop: 48, fontSize: 13, color: '#666' }}>A fictional store for testing AxGrade.</footer>
      </body>
    </html>
  );
}
