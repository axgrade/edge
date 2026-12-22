import { type EdgeContext } from '@axgrade/edge-core';
import {
  AxGradeWorker,
  type WorkerContext,
  type WorkerEnv,
} from '../../src/axgrade-worker.js';
import { type EdgeCache } from '../../src/cache-api-cache.js';
import { FakeNetwork } from './fake-network.js';
import { GATEWAY_URL, KEY, SITE } from './fixtures.js';
import { MemoryCacheApi } from './memory-cache-api.js';

export interface WorkerHarness {
  network: FakeNetwork;
  cache: MemoryCacheApi;
  pending: Promise<unknown>[];
  serve: (request: Request) => Promise<Response>;
}

export interface HarnessOptions {
  env?: WorkerEnv;
  cache?: () => Promise<EdgeCache>;
  network?: FakeNetwork;
  store?: MemoryCacheApi;
  injectHead?: EdgeContext['injectHead'];
}

export const ENV: WorkerEnv = {
  AXGRADE_EDGE_KEY: KEY,
  AXGRADE_EDGE_GATEWAY_URL: GATEWAY_URL,
};

export function createWorkerHarness(
  options: HarnessOptions = {},
): WorkerHarness {
  const network = options.network ?? new FakeNetwork();
  const cache = options.store ?? new MemoryCacheApi();
  const pending: Promise<unknown>[] = [];

  const ctx: WorkerContext = {
    waitUntil: (work) => {
      pending.push(work);
    },
  };

  const worker = new AxGradeWorker({
    fetch: network.fetch,
    cache: options.cache ?? (() => Promise.resolve(cache)),
    injectHead: options.injectHead,
    // Order: the burst flush runs as soon as a test awaits the pending waitUntil work.
    clock: { now: () => Date.now(), sleep: () => Promise.resolve() },
  });

  return {
    network,
    cache,
    pending,
    serve: (request) => worker.fetch([request, options.env ?? ENV, ctx]),
  };
}

export function siteRequest(path: string, init?: RequestInit): Request {
  return new Request(`${SITE}${path}`, init);
}

export function markdownRequest(
  path: string,
  headers: Record<string, string> = {},
): Request {
  return siteRequest(path, {
    headers: { accept: 'text/markdown', ...headers },
  });
}
