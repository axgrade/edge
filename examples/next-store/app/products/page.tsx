import type { Metadata } from 'next';
import { formatPrice, products } from '../products';

export const metadata: Metadata = { title: 'Products · Northwind Outfitters' };

export default function Products() {
  return (
    <section>
      <h1>Products</h1>
      <ul>
        {products.map((product) => (
          <li key={product.slug}>
            <a href={product.url}>{product.name}</a> — {formatPrice(product.price)}
            {product.inStock ? '' : ' (out of stock)'}
          </li>
        ))}
      </ul>
    </section>
  );
}
