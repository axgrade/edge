import {
  type Clock,
  createEdgeHandler,
  type EdgeContext,
  type EdgeHandler,
} from '@axgrade/edge-core';
import {
  CacheApiRepresentationCache,
  type EdgeCache,
} from './cache-api-cache.js';
import { EDGE_BUILD, HEADER } from './contract.js';
import { OriginForwarder } from './origin-forwarder.js';

export interface WorkerEnv {
  AXGRADE_EDGE_KEY: string;
  AXGRADE_EDGE_GATEWAY_URL?: string;
}

// Constraint: the Workers runtime calls fetch(request, env, ctx) positionally.
export type WorkerInvocation = [Request, WorkerEnv, WorkerContext];

export interface WorkerContext {
  waitUntil(work: Promise<unknown>): void;
}

export interface AxGradeWorkerDeps {
  fetch: typeof fetch;
  cache: () => Promise<EdgeCache>;
  injectHead: EdgeContext['injectHead'];
  // Constraint: tests only; the Worker entry leaves it unset, so the core uses Date and setTimeout.
  clock?: Clock | undefined;
}

export class AxGradeWorker {
  private handler: Promise<EdgeHandler> | undefined;

  constructor(private readonly deps: AxGradeWorkerDeps) {}

  async fetch([request, env, ctx]: WorkerInvocation): Promise<Response> {
    const origin = new OriginForwarder(this.deps.fetch);

    // Constraint: without a key the Worker is inert: the origin answers and no handler is built.
    if (!env.AXGRADE_EDGE_KEY) {
      return origin.send(request);
    }

    try {
      const handler = await this.handlerFor(env);

      return await handler.handle(request, {
        clientIp: request.headers.get(HEADER.connectingIp) ?? undefined,
        next: origin.send,
        injectHead: this.deps.injectHead,
        waitUntil: (work) => {
          ctx.waitUntil(work);
        },
      });
    } catch (error) {
      // Constraint: an origin that already failed is not asked twice; the visitor gets its error, as without the Worker.
      if (origin.wasCalled()) {
        throw error;
      }

      // Constraint: never break the customer's site; any other failure, missing bindings included, goes to the origin.
      return origin.send(request);
    }
  }

  private async handlerFor(env: WorkerEnv): Promise<EdgeHandler> {
    // Order: one handler per isolate, so the manifest, cache and telemetry buffer outlive a request.
    const setup = this.handler ?? this.createHandler(env);

    this.handler = setup;

    try {
      return await setup;
    } catch (error) {
      // Constraint: a failed setup is not kept; the next request retries it.
      if (this.handler === setup) {
        this.handler = undefined;
      }

      throw error;
    }
  }

  private async createHandler(env: WorkerEnv): Promise<EdgeHandler> {
    const { fetch, cache } = this.deps;
    const { AXGRADE_EDGE_KEY: key, AXGRADE_EDGE_GATEWAY_URL: gatewayUrl } = env;

    // Constraint: the core owns the default gateway and refuses a URL that is neither https nor loopback.
    return createEdgeHandler({
      ...EDGE_BUILD,
      key,
      ...(gatewayUrl === undefined ? {} : { gatewayUrl }),
      cache: new CacheApiRepresentationCache(await cache()),
      fetch,
      ...(this.deps.clock === undefined ? {} : { clock: this.deps.clock }),
    });
  }
}
