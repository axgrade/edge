import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductExtras } from '../../_components/product-extras';
import { formatPrice } from '../../price';
import { findProduct, products } from '../../products';
import { pageTitle } from '../../site';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams(): { slug: string }[] {
  return products.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const product = findProduct((await params).slug);

  return product
    ? {
        title: pageTitle(product.name),
        description: product.description,
        alternates: { canonical: product.url },
      }
    : { title: 'Not found' };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const product = findProduct((await params).slug);

  if (!product) notFound();

  return (
    <article>
      <AxgradeHead path={`/products/${product.slug}`} />
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <p>
        <strong>{formatPrice(product.price)}</strong>
        {product.inStock ? ' · In stock' : ' · Out of stock'}
      </p>
      <p>Category: {product.category}</p>
      <ProductExtras slug={product.slug} />
    </article>
  );
}
