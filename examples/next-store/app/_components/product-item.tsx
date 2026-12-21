// One product in a list; rendered on the server and in the browser alike.
import { formatPrice } from '../price';
import type { Product } from '../products';

export function ProductItem({ product }: { product: Product }) {
  return (
    <li>
      <a href={product.url}>{product.name}</a> — {formatPrice(product.price)}
      {product.inStock ? '' : ' (out of stock)'}
    </li>
  );
}
