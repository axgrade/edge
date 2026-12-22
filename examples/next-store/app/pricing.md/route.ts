// The price list as markdown, for agents that compare prices: what each product costs today, from the catalog the pages render.
import { productDetails } from '../merchandising';
import { formatPrice } from '../price';
import { products } from '../products';
import { site } from '../site';

export const dynamic = 'force-static';

const rows = products.map((product) => {
  const { salePrice } = productDetails(product);
  const listPrice = formatPrice(product.price);

  const cells = [
    `[${product.name}](${site.url}/products/${product.slug})`,
    product.category,
    salePrice ? formatPrice(salePrice) : listPrice,
    salePrice ? listPrice : '',
    product.inStock ? 'In stock' : 'Out of stock',
  ];

  return `| ${cells.join(' | ')} |`;
});

const priceList = [
  `# ${site.name} price list`,
  '',
  'Prices are per item. "Regular price" is filled in only for a product on sale.',
  '',
  '| Product | Category | Price | Regular price | Availability |',
  '| --- | --- | --- | --- | --- |',
  ...rows,
  '',
].join('\n');

export function GET(): Response {
  return new Response(priceList, {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
}
