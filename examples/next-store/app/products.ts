// The catalog the pages render; public/products.json carries the same items for a JSON source.
import catalog from '../public/products.json';

export interface Price {
  amount: number;
  currency: string;
}

export interface Product {
  slug: string;
  name: string;
  description: string;
  category: string;
  price: Price;
  inStock: boolean;
  url: string;
}

export const products: Product[] = catalog.products;

export function findProduct(slug: string): Product | undefined {
  return products.find((product) => product.slug === slug);
}

export function formatPrice({ amount, currency }: Price): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(
    amount,
  );
}
