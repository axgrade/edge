import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findProduct, formatPrice, products } from '../../products';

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

  return {
    title: product ? `${product.name} · Northwind Outfitters` : 'Not found',
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const product = findProduct((await params).slug);

  if (!product) notFound();

  // Constraint: the markup mirrors a real store (stable classes, schema.org microdata and JSON-LD), so the
  // AxGrade HTML source can derive selectors that do not depend on element position.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    sku: product.slug,
    name: product.name,
    description: product.description,
    category: product.category,
    offers: {
      '@type': 'Offer',
      price: product.price.amount.toFixed(2),
      priceCurrency: product.price.currency,
      availability: `https://schema.org/${product.inStock ? 'InStock' : 'OutOfStock'}`,
    },
  };

  return (
    <article
      className="product"
      itemScope
      itemType="https://schema.org/Product"
      data-sku={product.slug}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <meta itemProp="sku" content={product.slug} />
      <h1 className="product-name" itemProp="name">
        {product.name}
      </h1>
      <p className="product-description" itemProp="description">
        {product.description}
      </p>
      <p
        className="product-offer"
        itemProp="offers"
        itemScope
        itemType="https://schema.org/Offer"
      >
        <meta itemProp="priceCurrency" content={product.price.currency} />
        <strong
          className="product-price"
          itemProp="price"
          content={product.price.amount.toFixed(2)}
        >
          {formatPrice(product.price)}
        </strong>
        <link
          itemProp="availability"
          href={`https://schema.org/${product.inStock ? 'InStock' : 'OutOfStock'}`}
        />
        <span className="product-availability">
          {product.inStock ? ' · In stock' : ' · Out of stock'}
        </span>
      </p>
      <p className="product-category">
        Category: <span itemProp="category">{product.category}</span>
      </p>
    </article>
  );
}
