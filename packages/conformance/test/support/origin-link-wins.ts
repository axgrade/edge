import { HEADER } from '../../src/contract.js';

export function withOriginLink(
  response: Response,
  originLink: string | null,
): Response {
  if (originLink === null) {
    return response;
  }

  const headers = new Headers(response.headers);

  // Constraint: models a platform that applies the origin's own headers over the middleware's (Vercel, as
  // modelled from vercel dev): the origin's Link replaces the middleware's.
  headers.set(HEADER.link, originLink);

  // Workaround: Node's fetch cancels an unlocked body once its Response is collected; piping locks it.
  return new Response(
    response.body?.pipeThrough(new TransformStream()) ?? null,
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
}
