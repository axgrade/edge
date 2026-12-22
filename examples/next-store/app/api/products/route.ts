// One page of the catalog, for the "Load more" button on /catalog and the API: /api/products?page=2.
import { pageNumber, productPage } from '../../merchandising';
import { apiError } from '../api-error';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  const page = pageNumber(new URL(request.url).searchParams.get('page'));

  if (page === null) {
    return apiError(400, 'page must be a whole number from 1 up');
  }

  const catalogPage = productPage(page);

  return catalogPage.products.length > 0
    ? Response.json(catalogPage)
    : apiError(404, 'Page not found');
}
