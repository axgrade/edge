import {
  CONTENT_TYPE_HEADER,
  CONTINUATION_CONTENT_TYPE,
  MIDDLEWARE_NEXT_HEADER,
} from './contract.js';

export function markContinuationAsHtml(response: Response): Response {
  // Workaround: next() is an empty 200 signal with no content type, so the core would never add the
  // Link alternate. The manifest approves HTML pages only, so the host marks the continuation as HTML
  // for the core and removes the mark before Vercel sees it. Accepted cost: an approved path whose
  // origin answers 404 or non-HTML still gets the Link header; its body is untouched.
  if (isContinuation(response) && !response.headers.has(CONTENT_TYPE_HEADER)) {
    response.headers.set(CONTENT_TYPE_HEADER, CONTINUATION_CONTENT_TYPE);
  }

  return response;
}

export function unmarkContinuation(response: Response): Response {
  if (
    isContinuation(response) &&
    response.headers.get(CONTENT_TYPE_HEADER) === CONTINUATION_CONTENT_TYPE
  ) {
    response.headers.delete(CONTENT_TYPE_HEADER);
  }

  return response;
}

function isContinuation(response: Response): boolean {
  return response.headers.has(MIDDLEWARE_NEXT_HEADER);
}
