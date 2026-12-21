const SITE_URL = 'http://shop.example.test';

export async function forwardToOrigin(
  request: Request,
  originUrl: string,
): Promise<Response> {
  if (new URL(request.url).origin !== SITE_URL) {
    return fetch(request);
  }

  const { pathname, search } = new URL(request.url);

  // Workaround: workers-types has no RequestInit.duplex, so the test origin gets a buffered body.
  const body = request.body === null ? null : await request.arrayBuffer();

  return fetch(new URL(`${pathname}${search}`, originUrl), {
    method: request.method,
    headers: request.headers,
    body,
    redirect: 'manual',
  });
}
