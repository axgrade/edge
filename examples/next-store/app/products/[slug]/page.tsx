import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findProduct, formatPrice, products } from '../../products';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams(): { slug: string }[] {
  return products.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const product = findProduct((await params).slug);

  return { title: product ? `${product.name} · Northwind Outfitters` : 'Not found' };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const product = findProduct((await params).slug);

  if (!product) notFound();

  return (
    <article>
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <p>
        <strong>{formatPrice(product.price)}</strong>
        {product.inStock ? ' · In stock' : ' · Out of stock'}
      </p>
      <p>Category: {product.category}</p>
    </article>
  );
}
