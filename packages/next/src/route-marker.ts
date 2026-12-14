import {
  CONTENT_TYPE_HEADER,
  CONTINUATION_HEADERS,
  NON_HTML_REQUEST_HEADERS,
  ROUTE_CONTENT_TYPE,
} from './contract.js';

export interface MarkedRoute {
  response: Response;
  marked: boolean;
}

export function isContinuation(response: Response): boolean {
  return CONTINUATION_HEADERS.some((name) => response.headers.has(name));
}

export function markRouteAsHtml(
  continuation: Response,
  request: Request,
): MarkedRoute {
  const isHtmlRequest = !NON_HTML_REQUEST_HEADERS.some((name) =>
    request.headers.has(name),
  );

  if (!isHtmlRequest || continuation.headers.has(CONTENT_TYPE_HEADER)) {
    return { response: continuation, marked: false };
  }

  // Workaround: middleware runs before the route, so NextResponse.next() has no content type and the
  // core would never add the Link alternate. The manifest approves HTML pages only, so the host marks
  // the continuation as HTML for the core and removes the mark before Next sees it. Accepted cost: an
  // approved path whose route answers 404 or non-HTML still gets the Link header; its body is untouched.
  // Order: copy first, because a customer continuation may carry immutable headers.
  const response = new Response(continuation.body, continuation);

  response.headers.set(CONTENT_TYPE_HEADER, ROUTE_CONTENT_TYPE);

  return { response, marked: true };
}

export function unmarkRoute(response: Response): Response {
  if (
    isContinuation(response) &&
    response.headers.get(CONTENT_TYPE_HEADER) === ROUTE_CONTENT_TYPE
  ) {
    response.headers.delete(CONTENT_TYPE_HEADER);
  }

  return response;
}
