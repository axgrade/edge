import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { LoadMore } from '../_components/load-more';
import { ProductItem } from '../_components/product-item';
import { pageNumber, productPage } from '../merchandising';
import { pageTitle } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Catalog'),
  description: 'Browse every product, a page at a time.',
  alternates: { canonical: '/catalog' },
};

interface CatalogProps {
  searchParams: Promise<{ page?: string }>;
}

// The server renders one page of products; "Load more" appends the next ones in the browser.
export default async function Catalog({ searchParams }: CatalogProps) {
  const page = productPage(pageNumber((await searchParams).page) ?? 1);

  return (
    <section>
      <AxgradeHead path={'/catalog'} />
      <h1>Catalog</h1>
      <ul>
        {page.products.map((product) => (
          <ProductItem key={product.slug} product={product} />
        ))}
      </ul>
      {page.nextPage === null ? null : <LoadMore nextPage={page.nextPage} />}
    </section>
  );
}
