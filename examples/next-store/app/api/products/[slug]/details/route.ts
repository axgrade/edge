// Sale price, reviews and stock per size of one product, loaded by its page after it renders.
import { productDetails } from '../../../../merchandising';
import { findProduct } from '../../../../products';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const product = findProduct((await params).slug);

  return product
    ? Response.json(productDetails(product))
    : Response.json({ error: 'Product not found' }, { status: 404 });
}
