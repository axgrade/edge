import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { formatPrice } from '../price';
import { products } from '../products';
import { pageTitle } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Products'),
  alternates: { canonical: '/products' },
};

export default function Products() {
  return (
    <section>
      <AxgradeHead path={'/products'} />
      <h1>Products</h1>
      <ul>
        {products.map((product) => (
          <li key={product.slug}>
            <a href={product.url}>{product.name}</a> —{' '}
            {formatPrice(product.price)}
            {product.inStock ? '' : ' (out of stock)'}
          </li>
        ))}
      </ul>
    </section>
  );
}
