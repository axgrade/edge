// The store's own sitemap: every page a visitor can reach from the navigation.
import type { MetadataRoute } from 'next';
import { collections } from './merchandising';
import { products } from './products';
import { site } from './site';

const PAGES = [
  '/',
  '/about',
  '/products',
  '/catalog',
  '/collections',
  '/deals',
  '/gift-guide',
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PAGES,
    ...collections.map(({ slug }) => `/collections/${slug}`),
    ...products.map(({ url }) => url),
  ].map((path) => ({ url: `${site.url}${path}` }));
}
