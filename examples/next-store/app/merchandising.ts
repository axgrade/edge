// What the store puts around the catalog: collections, sale prices, reviews, stock per size and the gift guide.
// Every page and JSON route reads products through this module and ./products, so they all show the same data.
import type { Price } from './price';
import { findProduct, products, type Product } from './products';

export interface Collection {
  slug: string;
  name: string;
  description: string;
  productSlugs: string[];
}

export interface Review {
  author: string;
  rating: number;
  title: string;
  body: string;
}

export interface SizeStock {
  size: string;
  inStock: boolean;
}

export interface Deal extends Product {
  salePrice: Price;
}

export interface ProductDetails {
  salePrice: Price | null;
  rating: number | null;
  reviews: Review[];
  sizes: SizeStock[];
}

export interface GiftPick {
  product: Product;
  note: string;
}

export interface ProductPage {
  products: Product[];
  page: number;
  nextPage: number | null;
}

export const PAGE_SIZE = 6;
const RELATED_LIMIT = 3;

export const collections: Collection[] = [
  {
    slug: 'day-hiking',
    name: 'Day hiking',
    description:
      'Light packs, poles and the small things that make a long day on the trail easier.',
    productSlugs: [
      'trail-runner-backpack',
      'granite-daypack-18',
      'ridge-trekking-poles',
      'canyon-water-filter',
      'alpine-wool-socks',
    ],
  },
  {
    slug: 'camping',
    name: 'Camping',
    description: 'Shelter, sleep and a hot meal for nights away from the car.',
    productSlugs: [
      'basecamp-tent-2p',
      'drift-sleeping-pad',
      'ember-camp-stove',
      'canyon-water-filter',
    ],
  },
  {
    slug: 'rain-ready',
    name: 'Rain ready',
    description: 'Layers that keep you dry and warm when the forecast turns.',
    productSlugs: [
      'trailhead-rain-shell',
      'summit-down-jacket',
      'alpine-wool-socks',
    ],
  },
];

const SALE_AMOUNTS: Partial<Record<string, number>> = {
  'summit-down-jacket': 199,
  'ember-camp-stove': 45,
  'granite-daypack-18': 55,
};

const REVIEWS: Partial<Record<string, Review[]>> = {
  'trail-runner-backpack': [
    {
      author: 'Dana R.',
      rating: 5,
      title: 'Carries like it is not there',
      body: 'Ran a 30 km ridge loop with two liters and a jacket; the hip pockets fit my phone and snacks.',
    },
    {
      author: 'Luis M.',
      rating: 4,
      title: 'Great pack, snug sleeve',
      body: 'The hydration sleeve is tight for a 3 L bladder, but everything else is spot on.',
    },
  ],
  'summit-down-jacket': [
    {
      author: 'Priya K.',
      rating: 5,
      title: 'Warm at the summit at dawn',
      body: 'Packs down to the size of a water bottle and kept me warm at minus five with a light wind.',
    },
  ],
  'basecamp-tent-2p': [
    {
      author: 'Sam T.',
      rating: 4,
      title: 'Roomy for two',
      body: 'Pitched it in ten minutes in the dark; two vestibules swallow both packs.',
    },
    {
      author: 'Avery J.',
      rating: 3,
      title: 'Solid but heavy',
      body: 'Stayed dry through a night of rain, though it is heavy for solo trips.',
    },
  ],
};

const SIZES: Partial<Record<string, SizeStock[]>> = {
  'summit-down-jacket': [
    { size: 'S', inStock: true },
    { size: 'M', inStock: true },
    { size: 'L', inStock: false },
    { size: 'XL', inStock: true },
  ],
  'alpine-wool-socks': [
    { size: 'S', inStock: false },
    { size: 'M', inStock: true },
    { size: 'L', inStock: true },
  ],
  'trailhead-rain-shell': [
    { size: 'S', inStock: true },
    { size: 'M', inStock: false },
    { size: 'L', inStock: true },
  ],
};

const GIFT_NOTES: [slug: string, note: string][] = [
  [
    'alpine-wool-socks',
    'The stocking filler every hiker actually wears, all year round.',
  ],
  [
    'ember-camp-stove',
    'For the friend who swears coffee tastes better at the trailhead.',
  ],
  [
    'ridge-trekking-poles',
    'A gift for knees on the way down from a long climb.',
  ],
  [
    'summit-down-jacket',
    'The splurge: a jacket for cold starts and windy summits.',
  ],
];

const requireProduct = (slug: string): Product => {
  const product = findProduct(slug);

  if (!product) throw new Error(`Unknown product in merchandising: ${slug}`);

  return product;
};

const salePriceOf = (product: Product): Price | null => {
  const amount = SALE_AMOUNTS[product.slug];

  return amount === undefined
    ? null
    : { amount, currency: product.price.currency };
};

export function findCollection(slug: string): Collection | undefined {
  return collections.find((collection) => collection.slug === slug);
}

export function collectionProducts(collection: Collection): Product[] {
  return collection.productSlugs.map(requireProduct);
}

export function collectionsOf({ slug }: Product): Collection[] {
  return collections.filter(({ productSlugs }) => productSlugs.includes(slug));
}

// Other products of the same collections, each one once, in the order the collections list them.
export function relatedProducts(product: Product): Product[] {
  const others = new Set(collectionsOf(product).flatMap(collectionProducts));
  others.delete(product);

  return [...others].slice(0, RELATED_LIMIT);
}

export function deals(): Deal[] {
  return products.flatMap((product) => {
    const salePrice = salePriceOf(product);

    return salePrice ? [{ ...product, salePrice }] : [];
  });
}

export function productPage(page: number): ProductPage {
  const start = (page - 1) * PAGE_SIZE;
  const hasMore = start + PAGE_SIZE < products.length;

  return {
    products: products.slice(start, start + PAGE_SIZE),
    page,
    nextPage: hasMore ? page + 1 : null,
  };
}

// A page number from a query string, the first page when there is none; null for anything but a whole number from 1 up.
export function pageNumber(value: string | null | undefined): number | null {
  const page = Number(value ?? '1');

  return Number.isInteger(page) && page >= 1 ? page : null;
}

export function productDetails(product: Product): ProductDetails {
  const reviews = REVIEWS[product.slug] ?? [];
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);

  return {
    salePrice: salePriceOf(product),
    rating: reviews.length > 0 ? total / reviews.length : null,
    reviews,
    sizes: SIZES[product.slug] ?? [],
  };
}

export function giftPicks(): GiftPick[] {
  return GIFT_NOTES.map(([slug, note]) => ({
    product: requireProduct(slug),
    note,
  }));
}
