const SITE_URL = 'http://shop.example.test';

interface ForwardInput {
  request: Request;
  originUrl: string;
  signal: AbortSignal | null | undefined;
}

export async function forwardToOrigin({
  request,
  originUrl,
  signal,
}: ForwardInput): Promise<Response> {
  if (new URL(request.url).origin !== SITE_URL) {
    // Constraint: Node's Request holds its signal weakly, so the timeout goes to fetch itself or it may never fire.
    return fetch(request, signal ? { signal } : {});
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
