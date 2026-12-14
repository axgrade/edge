import { createEdgeHandler, type EdgeHandler } from '@axgrade/edge-core';
import { type FakeGateway, GATEWAY_URL, KEY } from './fake-gateway.js';
import { LaterClock } from './later-clock.js';

export const SITE = 'http://shop.example.test';
export const DOCS_URL = `${SITE}/docs`;
export const ORIGIN_HTML = '<html><body>origin page</body></html>';
export const HTML_TYPE = 'text/html; charset=utf-8';
export const GPTBOT = 'Mozilla/5.0 (compatible; GPTBot/1.2)';

export async function forwardToOrigin(
  request: Request,
  originUrl: string,
): Promise<Response> {
  const { pathname, search } = new URL(request.url);

  return fetch(
    new Request(new URL(`${pathname}${search}`, originUrl), {
      method: request.method,
      headers: request.headers,
      body: request.body === null ? null : await request.arrayBuffer(),
      redirect: 'manual',
    }),
  );
}

export function originPage(): Response {
  return new Response(ORIGIN_HTML, {
    headers: { 'content-type': HTML_TYPE },
  });
}

export function agentVisit(): Request {
  return new Request(DOCS_URL, { headers: { 'user-agent': GPTBOT } });
}

export function handlerWith(gateway: FakeGateway): EdgeHandler {
  return createEdgeHandler({
    gatewayUrl: GATEWAY_URL,
    key: KEY,
    runtime: 'test',
    version: '0.0.0',
    build: '0'.repeat(64),
    clock: new LaterClock(),
    fetch: (input) => gateway.fetch(input),
  });
}
