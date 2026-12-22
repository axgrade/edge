// Sale price, reviews and stock per size of one product: the data its page shows, as JSON (see /developers).
import { productDetails } from '../../../../merchandising';
import { findProduct } from '../../../../products';
import { apiError } from '../../../api-error';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const product = findProduct((await params).slug);

  return product
    ? Response.json(productDetails(product))
    : apiError(404, 'Product not found');
}
