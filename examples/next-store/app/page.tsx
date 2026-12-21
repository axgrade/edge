import { products } from './products';

export default function Home() {
  const featured = products.filter((product) => product.inStock).slice(0, 3);

  return (
    <section>
      <h1>Gear for the trail ahead</h1>
      <p>
        Northwind Outfitters sells backpacks, apparel and shelter for day hikes and multi-day treks. Orders over $100
        ship free in the US.
      </p>
      <h2>Featured</h2>
      <ul>
        {featured.map((product) => (
          <li key={product.slug}>
            <a href={product.url}>{product.name}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
