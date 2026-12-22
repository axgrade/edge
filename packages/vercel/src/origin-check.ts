import {
  DISCOVERY_FILE_PATHS,
  ORIGIN_CHECK_HEADER,
  ORIGIN_CHECK_METHOD,
  ORIGIN_CHECK_REDIRECT,
  ORIGIN_CHECK_TIMEOUT_MS,
  ORIGIN_CHECK_VALUE,
  WELL_KNOWN_PREFIX,
} from './contract.js';

export type FetchOrigin = (
  request: Request,
  init: RequestInit,
) => Promise<Response>;

export function isDiscoveryPath(url: string): boolean {
  const { pathname } = new URL(url);

  return (
    DISCOVERY_FILE_PATHS.has(pathname) || pathname.startsWith(WELL_KNOWN_PREFIX)
  );
}

export function isOriginCheck(message: Request | Response): boolean {
  return message.headers.has(ORIGIN_CHECK_HEADER);
}

export async function checkOrigin(
  request: Request,
  fetchOrigin: FetchOrigin,
): Promise<Response | undefined> {
  try {
    // Constraint: the header is not stripped before the origin; this request is our own probe, and it makes
    // the middleware it re-enters continue at once with next(), with no core call and no telemetry.
    const answer = await fetchOrigin(
      new Request(request.url, {
        method: ORIGIN_CHECK_METHOD,
        headers: { [ORIGIN_CHECK_HEADER]: ORIGIN_CHECK_VALUE },
        redirect: ORIGIN_CHECK_REDIRECT,
      }),
      // Constraint: on fetch, not on the Request, which holds its signal weakly in Node: garbage-collected, the timeout never fires.
      { signal: AbortSignal.timeout(ORIGIN_CHECK_TIMEOUT_MS) },
    );

    // Constraint: only the status reaches the core; the marker tells the host to let Vercel serve the origin.
    return new Response(null, {
      status: answer.status,
      headers: { [ORIGIN_CHECK_HEADER]: ORIGIN_CHECK_VALUE },
    });
  } catch {
    // Constraint: never break the customer's site; a failed or slow check keeps the origin.
    return undefined;
  }
}
