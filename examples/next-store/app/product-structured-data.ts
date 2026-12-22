// Product page JSON-LD, built from the same values the page shows, so the markup never claims more than the page.
import type { ProductDetails } from './merchandising';
import type { Product } from './products';
import { jsonLd, organization, site } from './site';

const BEST_RATING = 5;

const reviewsOf = ({ rating, reviews }: ProductDetails) =>
  rating === null
    ? {}
    : {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: rating.toFixed(1),
          reviewCount: reviews.length,
          bestRating: BEST_RATING,
        },
        review: reviews.map((review) => ({
          '@type': 'Review',
          name: review.title,
          reviewBody: review.body,
          author: { '@type': 'Person', name: review.author },
          reviewRating: {
            '@type': 'Rating',
            ratingValue: review.rating,
            bestRating: BEST_RATING,
          },
        })),
      };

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
      ...reviewsOf(details),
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
