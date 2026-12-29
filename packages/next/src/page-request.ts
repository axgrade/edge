import { NextRequest } from 'next/server.js';
import {
  GENERATION_HEADER,
  MARKDOWN_TWIN,
  NEXT_URL,
  PATH_SEPARATOR,
  TRAILING_SLASHES,
} from './contract.js';
import { isDiscoveryPath } from './origin-check.js';

const REMOVED = '';

export function isPageText(request: Request, answer: Response): boolean {
  // Constraint: a discovery file such as /agents.md is no page's text; the home's /index.md is, and so is any answer of a generation.
  return (
    answer.headers.has(GENERATION_HEADER) ||
    new URL(request.url).pathname === MARKDOWN_TWIN.root ||
    !isDiscoveryPath(request.url)
  );
}

export function pageRequestOf(request: NextRequest): NextRequest | undefined {
  const url = new URL(request.url);
  const pagePath = pagePathOf(url.pathname);

  if (pagePath === undefined) {
    return undefined;
  }

  url.pathname =
    pagePath !== PATH_SEPARATOR && endsPagesWithSlash(request)
      ? pagePath + PATH_SEPARATOR
      : pagePath;

  const nextUrl = request.nextUrl.clone();

  nextUrl.href = url.href;

  // Workaround: a new NextRequest does not know the site's basePath, i18n and trailingSlash; the copied nextUrl does.
  return Object.defineProperty(new NextRequest(url, request), NEXT_URL, {
    value: nextUrl,
  });
}

function pagePathOf(pathname: string): string | undefined {
  // Constraint: the same reading as the core's, which also takes `/guide.md/` as the twin of `/guide`.
  const path = pathname.replace(TRAILING_SLASHES, REMOVED);

  if (path === MARKDOWN_TWIN.root) {
    return PATH_SEPARATOR;
  }

  return MARKDOWN_TWIN.suffix.test(path)
    ? path.replace(MARKDOWN_TWIN.suffix, REMOVED)
    : undefined;
}

function endsPagesWithSlash(request: NextRequest): boolean {
  // Workaround: Next.js tells a middleware the site's trailingSlash only through the URLs it formats, and reads the setting only at `/`.
  const url = request.nextUrl.clone();

  url.href = new URL(PATH_SEPARATOR, request.url).href;
  url.pathname = MARKDOWN_TWIN.root;

  return new URL(url.href).pathname.endsWith(PATH_SEPARATOR);
}
