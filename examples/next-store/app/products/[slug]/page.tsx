import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductContext } from '../../_components/product-context';
import { ProductExtras } from '../../_components/product-extras';
import { productDetails } from '../../merchandising';
import { formatPrice } from '../../price';
import { productStructuredData } from '../../product-structured-data';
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

  const details = productDetails(product);

  return (
    <article>
      <AxgradeHead path={`/products/${product.slug}`} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: productStructuredData(product, details),
        }}
      />
      <h1>{product.name}</h1>
      <p>{product.description}</p>
      <p>
        <strong>{formatPrice(details.salePrice ?? product.price)}</strong>
        {details.salePrice ? (
          <>
            {' '}
            on sale, was <s>{formatPrice(product.price)}</s>
          </>
        ) : null}
        {product.inStock ? ' · In stock' : ' · Out of stock'}
      </p>
      <p>Category: {product.category}</p>
      <ProductExtras details={details} />
      <ProductContext product={product} />
    </article>
  );
}
