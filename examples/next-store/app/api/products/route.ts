// One page of the catalog, for the "Load more" button on /catalog: /api/products?page=2.
import { pageNumber, productPage } from '../../merchandising';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  const page = pageNumber(new URL(request.url).searchParams.get('page'));

  return Response.json(productPage(page));
}
