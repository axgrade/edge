/// <reference types="node" />

import { Session } from 'node:inspector/promises';
import { setImmediate } from 'node:timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

const MCP_ROUTE = '/mcp/acme-shop';
const MCP_URL = `https://mcp.axgrade.test${MCP_ROUTE}`;
const INITIALIZE = '{"jsonrpc":"2.0","id":1,"method":"initialize"}';
const AGENT_TOKEN = 'Bearer agent-token';
const SESSION = 'session-1';
const EVENT = 'event: message\ndata: {"jsonrpc":"2.0","id":1}\n\n';
const SSE_TYPE = 'text/event-stream';
const TWENTY_SECONDS_MS = 20_000;

type HeaderValues = Record<string, string | null | undefined>;

interface ReceivedRelay {
  request: Request;
  body: string;
}

function relayingGateway(received: ReceivedRelay[] = []): FakeGateway {
  const gateway = servingGateway(manifestFixture({ mcpUrl: MCP_URL }));

  gateway.answerWith(MCP_ROUTE, async (request) => {
    received.push({ request, body: await request.text() });

    return new Response(EVENT, {
      status: 200,
      headers: {
        allow: 'POST',
        'content-type': SSE_TYPE,
        'mcp-session-id': SESSION,
        'set-cookie': 'axgrade=1',
        'x-internal': 'upstream',
      },
    });
  });

  return gateway;
}

function originAnswering(status: number): () => Promise<Response> {
  return () => Promise.resolve(new Response(ORIGIN_HTML, { status }));
}

function mcpPost(path = '/mcp', headers: Record<string, string> = {}): Request {
  return siteRequest(path, {
    method: 'POST',
    body: INITIALIZE,
    headers: {
      accept: `application/json, ${SSE_TYPE}`,
      'content-type': 'application/json',
      ...headers,
    },
  });
}

describe('MCP on the customer origin', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('relays a POST to the manifest MCP server with its body and MCP headers, and streams the answer back', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    const response = await harness.handler.handle(
      mcpPost('/mcp', {
        authorization: AGENT_TOKEN,
        'mcp-session-id': SESSION,
        'mcp-protocol-version': '2025-06-18',
        'user-agent': 'Claude-User/1.0',
        cookie: 'session=visitor',
        connection: 'keep-alive',
        'x-forwarded-for': '203.0.113.9',
      }),
      { next: originAnswering(404) },
    );

    const [relay] = received;

    const sent = Object.fromEntries(
      [
        'authorization',
        'mcp-session-id',
        'mcp-protocol-version',
        'user-agent',
        'cookie',
        'connection',
        'x-forwarded-for',
      ].map((name) => [name, relay?.request.headers.get(name)]),
    );

    const answered = Object.fromEntries(
      [
        'allow',
        'content-type',
        'mcp-session-id',
        'x-axgrade-installation',
        'set-cookie',
        'x-internal',
      ].map((name) => [name, response.headers.get(name)]),
    );

    expect(relay?.request.url).toBe(MCP_URL);
    expect(relay?.request.method).toBe('POST');
    expect(relay?.body).toBe(INITIALIZE);

    expect(sent).toEqual({
      authorization: AGENT_TOKEN,
      'mcp-session-id': SESSION,
      'mcp-protocol-version': '2025-06-18',
      'user-agent': 'Claude-User/1.0',
      cookie: null,
      connection: null,
      'x-forwarded-for': null,
    } satisfies HeaderValues);

    expect(response.status).toBe(200);

    expect(answered).toEqual({
      allow: 'POST',
      'content-type': SSE_TYPE,
      'mcp-session-id': SESSION,
      'x-axgrade-installation': 'inst_1',
      'set-cookie': null,
      'x-internal': null,
    } satisfies HeaderValues);

    expect(await response.text()).toBe(EVENT);
  });

  it("never sends the site's Basic credentials to the MCP server", async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    await harness.handler.handle(
      mcpPost('/mcp', { authorization: 'Basic c2l0ZTpzZWNyZXQ=' }),
      { next: originAnswering(404) },
    );

    expect(received[0]?.request.headers.get('authorization')).toBeNull();
  });

  it('relays GET with Last-Event-ID and DELETE, the other Streamable HTTP methods', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    await harness.handler.handle(
      siteRequest('/mcp', { headers: { 'last-event-id': '7' } }),
      { next: originAnswering(404) },
    );

    await harness.handler.handle(siteRequest('/mcp', { method: 'DELETE' }), {
      next: originAnswering(404),
    });

    expect(received.map(({ request }) => request.method)).toEqual([
      'GET',
      'DELETE',
    ]);

    expect(received[0]?.request.headers.get('last-event-id')).toBe('7');
  });

  it('keeps an event stream alive until a delayed reader can read and cancel it', async () => {
    const gateway = servingGateway(manifestFixture({ mcpUrl: MCP_URL }));
    const encoder = new TextEncoder();
    const cancel = vi.fn();
    let upstream: WeakRef<Response> | undefined;

    gateway.answerWith(MCP_ROUTE, () => {
      const response = new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => {
            controller.enqueue(encoder.encode(EVENT));
          },
          cancel,
        }),
        { headers: { 'content-type': SSE_TYPE } },
      );

      upstream = new WeakRef(response);

      return Promise.resolve(response);
    });

    const harness = createHarness(gateway);
    const inspector = new Session();

    const response = await harness.handler.handle(siteRequest('/mcp'), {
      next: originAnswering(404),
    });

    inspector.connect();

    try {
      await setImmediate();
      await inspector.post('HeapProfiler.collectGarbage');
    } finally {
      inspector.disconnect();
    }

    expect(upstream?.deref()).toBeInstanceOf(Response);

    const reader = response.body?.getReader();
    const first = await reader?.read();

    expect(new TextDecoder().decode(first?.value)).toBe(EVENT);

    await reader?.cancel();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('lets the origin keep /mcp when it serves it itself', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    const response = await harness.handler.handle(mcpPost(), {
      next: originAnswering(405),
    });

    expect(response.status).toBe(405);
    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(received).toEqual([]);
  });

  it('relays a POST that a static site refuses with 405 where it has nothing', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    const response = await harness.handler.handle(mcpPost(), {
      next: ({ method }) => originAnswering(method === 'HEAD' ? 404 : 405)(),
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(EVENT);
    expect(received.map(({ body }) => body)).toEqual([INITIALIZE]);
  });

  it.each([200, 401, 405, 503])(
    'lets the site keep /mcp when it refuses the POST and answers HEAD with %i',
    async (headStatus) => {
      const received: ReceivedRelay[] = [];
      const harness = createHarness(relayingGateway(received));

      const response = await harness.handler.handle(mcpPost(), {
        next: ({ method }) =>
          originAnswering(method === 'HEAD' ? headStatus : 405)(),
      });

      expect(response.status).toBe(405);
      expect(received).toEqual([]);
    },
  );

  it('keeps the refusal of the site when its HEAD check fails', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    const response = await harness.handler.handle(mcpPost(), {
      next: ({ method }) =>
        method === 'HEAD'
          ? Promise.reject(new TypeError('fetch failed'))
          : originAnswering(405)(),
    });

    expect(response.status).toBe(405);
    expect(received).toEqual([]);
  });

  it('passes /mcp through when the manifest has no MCP server', async () => {
    const gateway = servingGateway(manifestFixture({ mcpUrl: undefined }));
    const harness = createHarness(gateway);

    const response = await harness.serve(mcpPost());

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(harness.origin.requests[0]?.method).toBe('POST');
  });

  it.each(['/mcp/', '/mcp/other', '/mcpx', '/api/mcp'])(
    'never relays another path: %s',
    async (path) => {
      const received: ReceivedRelay[] = [];
      const harness = createHarness(relayingGateway(received));

      const response = await harness.serve(mcpPost(path));

      expect(await response.text()).toBe(ORIGIN_HTML);
      expect(received).toEqual([]);
    },
  );

  it('passes HEAD /mcp through', async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    await harness.serve(siteRequest('/mcp', { method: 'HEAD' }));

    expect(received).toEqual([]);
    expect(harness.origin.requests).toHaveLength(1);
  });

  it("answers the origin's 404 when the body is over the limit", async () => {
    const received: ReceivedRelay[] = [];
    const harness = createHarness(relayingGateway(received));

    const response = await harness.handler.handle(
      siteRequest('/mcp', {
        method: 'POST',
        body: 'x'.repeat(1024 * 1024 + 1),
      }),
      { next: originAnswering(404) },
    );

    expect(response.status).toBe(404);
    expect(received).toEqual([]);
  });

  it("answers the origin's 404 when the MCP server is down", async () => {
    const gateway = relayingGateway();
    const harness = createHarness(gateway);

    gateway.goDown();

    const response = await harness.handler.handle(mcpPost(), {
      next: originAnswering(404),
    });

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it.each([502, 503, 522])(
    "answers the origin's 404 when the MCP server is down behind its CDN: %i",
    async (status) => {
      const gateway = servingGateway(manifestFixture({ mcpUrl: MCP_URL }));

      gateway.answerWithStatus(MCP_ROUTE, status);

      const response = await createHarness(gateway).handler.handle(mcpPost(), {
        next: originAnswering(404),
      });

      expect(response.status).toBe(404);
      expect(await response.text()).toBe(ORIGIN_HTML);
    },
  );

  it("answers the origin's 404 when the MCP server sends no headers in time", async () => {
    vi.useFakeTimers();

    const gateway = servingGateway(manifestFixture({ mcpUrl: MCP_URL }));

    gateway.answerSlowly(MCP_ROUTE);

    const harness = createHarness(gateway);

    const pending = harness.handler.handle(mcpPost(), {
      next: originAnswering(404),
    });

    await vi.advanceTimersByTimeAsync(TWENTY_SECONDS_MS);

    expect((await pending).status).toBe(404);
  });
});
