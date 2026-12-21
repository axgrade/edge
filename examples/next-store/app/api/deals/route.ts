// The deals the /deals page loads in the browser: every product with a sale price.
import { deals } from '../../merchandising';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ deals: deals() });
}
