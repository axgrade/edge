import { VISITOR_REDIRECT } from '../../src/defaults.js';
import { HttpMethod } from '../../src/enums/http-method.enum.js';

export function forwardToOrigin(
  request: Request,
  originUrl: string,
): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const target = new URL(`${pathname}${search}`, originUrl);

  return fetch(
    new Request(target, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: VISITOR_REDIRECT,
      duplex: 'half',
    }),
  );
}

export function methodOf(
  body: string | undefined,
  method?: HttpMethod,
): HttpMethod {
  return method ?? (body === undefined ? HttpMethod.Get : HttpMethod.Post);
}
