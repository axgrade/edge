// Stock per size, rating and reviews of one product, rendered on the server with its page.
import type { ProductDetails } from '../merchandising';

export function ProductExtras({ details }: { details: ProductDetails }) {
  return (
    <>
      {details.sizes.length > 0 ? (
        <section>
          <h2>Sizes</h2>
          <ul>
            {details.sizes.map(({ size, inStock }) => (
              <li key={size}>
                {size}: {inStock ? 'in stock' : 'sold out'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2>Reviews</h2>
        {details.rating === null ? (
          <p>No reviews yet.</p>
        ) : (
          <>
            <p>
              Rated {details.rating.toFixed(1)} out of 5 by{' '}
              {details.reviews.length}{' '}
              {details.reviews.length === 1 ? 'customer' : 'customers'}.
            </p>
            {details.reviews.map((review) => (
              <blockquote key={review.author}>
                <p>
                  <strong>{review.title}</strong> ({review.rating}/5)
                </p>
                <p>{review.body}</p>
                <footer>{review.author}</footer>
              </blockquote>
            ))}
          </>
        )}
      </section>
    </>
  );
}
