// As the package README says: wrap the site's middleware (none here) and copy the recommended matcher.
import { withAxgrade } from '@axgrade/edge-next';

export default withAxgrade();

export const config = {
  matcher: [
    '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)',
    '/llms.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/mcp',
    '/.well-known/:path*',
  ],
};
