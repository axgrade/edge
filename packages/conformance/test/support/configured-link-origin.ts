import { HEADER } from '../../src/contract.js';
import { forwardToOrigin } from './origin-forward.js';

export async function originWithoutLink(
  request: Request,
  originUrl: string,
): Promise<Response> {
  const origin = await forwardToOrigin(request, originUrl);
  const headers = new Headers(origin.headers);

  // Constraint: models a middleware host (Next.js): the origin's configured Link is applied before the
  // middleware, and the middleware's Link replaces it, so the core sees the origin without its Link.
  headers.delete(HEADER.link);

  // Workaround: Node's fetch cancels an unlocked body once its Response is collected; piping locks it.
  return new Response(origin.body?.pipeThrough(new TransformStream()) ?? null, {
    status: origin.status,
    statusText: origin.statusText,
    headers,
  });
}
