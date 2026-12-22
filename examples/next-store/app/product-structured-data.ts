// Product page JSON-LD, built from the same values the page shows, so the markup never claims more than the page.
// The reviews are sample text, so they stay out: search engines treat Review markup as real customers.
import type { ProductDetails } from './merchandising';
import type { Product } from './products';
import { jsonLd, organization, site } from './site';

export function productStructuredData(
  product: Product,
  details: ProductDetails,
): string {
  const url = `${site.url}${product.url}`;
  const price = details.salePrice ?? product.price;
  const store = { '@id': organization['@id'] };
  const trail = [
    { name: site.name, item: `${site.url}/` },
    { name: 'Products', item: `${site.url}/products` },
    { name: product.name, item: url },
  ];

  return jsonLd([
    organization,
    {
      '@type': 'Product',
      '@id': `${url}#product`,
      name: product.name,
      description: product.description,
      category: product.category,
      url,
      brand: store,
      offers: {
        '@type': 'Offer',
        url,
        price: price.amount.toFixed(2),
        priceCurrency: price.currency,
        availability: `https://schema.org/${product.inStock ? 'InStock' : 'OutOfStock'}`,
        seller: store,
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: trail.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        ...step,
      })),
    },
  ]);
}
