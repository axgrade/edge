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
}

export const SITE = 'https://shop.example';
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
    ...overrides,
  };
}

export function createClock(
  start = Date.UTC(2026, 11, 14, 12, 0, 0),
): MutableClock {
  let now = start;

  return {
    now: () => now,
    advance: (ms) => {
      now += ms;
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
            'content-type': 'text/html; charset=utf-8',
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
  const handler = createEdgeHandler({
    gatewayUrl: GATEWAY_URL,
    credential: 'cred_secret',
    runtime: 'test',
    version: '1.2.3',
    build: 'abc123',
    clock,
    fetch: gateway.fetch,
    ...overrides,
  });

  return {
    handler,
    origin,
    clock,
    pending,
    context: {
      next: origin.next,
      waitUntil: (work) => {
        pending.push(work);
      },
    },
  };
}

export function siteRequest(path: string, init: RequestInit = {}): Request {
  return new Request(`${SITE}${path}`, init);
}

export function markdownRequest(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);

  if (!headers.has('accept')) {
    headers.set('accept', 'text/markdown, text/html;q=0.8');
  }

  return siteRequest(path, { ...init, headers });
}

export async function settle(harness: Harness): Promise<void> {
  await Promise.all(harness.pending.splice(0));
}

export const MARKDOWN = '# Docs\n\nAgent-ready page.\n';
export const SECOND_MS = 1000;

export function servingGateway(manifest = manifestFixture()): FakeGateway {
  const gateway = new FakeGateway();

  gateway.serveManifest(manifest);
  gateway.serveRepresentation(MARKDOWN, manifest);
  gateway.acceptTelemetry();

  return gateway;
}
