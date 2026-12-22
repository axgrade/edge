import { expect } from 'vitest';
import { HEADER, MEDIA_TYPE } from '../../src/contract.js';
import {
  createEdgeHandler,
  EDGE_MANIFEST_CONTRACT,
  type Clock,
  type EdgeContext,
  type EdgeHandler,
  type EdgeHandlerOptions,
  type EdgeManifest,
} from '../../src/index.js';
import { FakeGateway, GATEWAY_URL } from './fake-gateway.js';

export interface MutableClock extends Clock {
  advance: (ms: number) => void;
  // Order: wakes every pending sleep, as if its delay had passed; settle() calls it.
  wake: () => void;
}

export interface Origin {
  next: EdgeContext['next'];
  requests: Request[];
}

export interface Harness {
  handler: EdgeHandler;
  origin: Origin;
  clock: MutableClock;
  pending: Promise<unknown>[];
  context: EdgeContext;
  serve: (request: Request) => Promise<Response>;
}

export const SITE = 'https://shop.example';
export const START_PATH = '/docs/start';
export const KEY = `axge_${'a'.repeat(32)}_c2VjcmV0`;
export const AUTHORIZATION = `Bearer ${KEY}`;
export const MARKDOWN = '# Docs\n\nAgent-ready page.\n';
export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const ORIGIN_HTML = '<html><body>origin page</body></html>';

export function manifestFixture(
  overrides: Partial<EdgeManifest> = {},
): EdgeManifest {
  return {
    contractVersion: EDGE_MANIFEST_CONTRACT,
    installationId: 'inst_1',
    generationId: 'gen_1',
    approvedPrefixes: ['/docs'],
    pathHashes: [],
    ttlSeconds: 300,
    staleWindowSeconds: 600,
    classifiedAgentOptIn: [],
    operatorDirectoryVersion: 'dir_1',
    mcpUrl: 'https://mcp.axgrade.test/mcp/acme-shop',
    files: [],
    stepAside: { quotaExhausted: false, renewsAt: null },
    ...overrides,
  };
}

export const UNKNOWN_MAJOR_MANIFEST = manifestFixture({
  contractVersion: 'edge-manifest/2',
});

export function testOptions(
  gateway: FakeGateway,
  overrides: Partial<EdgeHandlerOptions> = {},
): EdgeHandlerOptions {
  return {
    gatewayUrl: GATEWAY_URL,
    key: KEY,
    runtime: 'test',
    version: '1.2.3',
    build: 'abc123',
    fetch: gateway.fetch,
    ...overrides,
  };
}

export function contextWith(response: Response): EdgeContext {
  return { next: () => Promise.resolve(response) };
}

export function createClock(
  start = Date.UTC(2026, 11, 14, 12, 0, 0),
): MutableClock {
  let now = start;
  const sleeping: (() => void)[] = [];

  return {
    now: () => now,
    sleep: () =>
      new Promise((resolve) => {
        sleeping.push(resolve);
      }),
    advance: (ms) => {
      now += ms;
    },
    wake: () => {
      for (const resolve of sleeping.splice(0)) {
        resolve();
      }
    },
  };
}

export function createOrigin(): Origin {
  const origin: Origin = {
    requests: [],
    next: (request) => {
      origin.requests.push(request);

      return Promise.resolve(
        new Response(ORIGIN_HTML, {
          status: 200,
          headers: {
            [HEADER.contentType]: `${MEDIA_TYPE.html}; charset=utf-8`,
            'set-cookie': 'session=abc',
            'x-origin': 'yes',
          },
        }),
      );
    },
  };

  return origin;
}

export function createHarness(
  gateway: FakeGateway,
  overrides: Partial<EdgeHandlerOptions> = {},
): Harness {
  const clock = createClock();
  const origin = createOrigin();
  const pending: Promise<unknown>[] = [];

  const handler = createEdgeHandler(
    testOptions(gateway, { clock, ...overrides }),
  );

  const context: EdgeContext = {
    next: origin.next,
    waitUntil: (work) => {
      pending.push(work);
    },
  };

  return {
    handler,
    origin,
    clock,
    pending,
    context,
    serve: (request) => handler.handle(request, context),
  };
}

export function siteRequest(path: string, init: RequestInit = {}): Request {
  return new Request(`${SITE}${path}`, init);
}

export function markdownRequest(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);

  if (!headers.has(HEADER.accept)) {
    headers.set(
      HEADER.accept,
      `${MEDIA_TYPE.markdown}, ${MEDIA_TYPE.html};q=0.8`,
    );
  }

  return siteRequest(path, { ...init, headers });
}

export function startRequest(init: RequestInit = {}): Request {
  return markdownRequest(START_PATH, init);
}

export async function settle(harness: Harness): Promise<void> {
  harness.clock.wake();
  await Promise.all(harness.pending.splice(0));
}

export function servingGateway(manifest = manifestFixture()): FakeGateway {
  const gateway = new FakeGateway();

  gateway.serveManifest(manifest);
  gateway.serveRepresentation(MARKDOWN, manifest);
  gateway.acceptTelemetry();

  return gateway;
}

export async function expectOriginAnswer(response: Response): Promise<void> {
  expect(await response.text()).toBe(ORIGIN_HTML);
}
