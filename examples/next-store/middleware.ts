// As the package README says: wrap the site's middleware (none here) and copy the recommended matcher.
import { withAxgrade } from '@axgrade/edge-next';

export default withAxgrade();

export const config = {
  matcher: [
    '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)',
    '/llms.txt',
    '/.well-known/:path*',
  ],
};
