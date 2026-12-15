import { type EdgeHandler } from '@axgrade/edge-core';
import { type NetlifyContext } from './options.js';

export interface NetlifyEdgeFunctionDeps {
  handler: EdgeHandler;
}

export class NetlifyEdgeFunction {
  constructor(private readonly deps: NetlifyEdgeFunctionDeps) {}

  async handle(request: Request, context: NetlifyContext): Promise<Response> {
    const continuation = { hasStarted: false };

    const origin = () => {
      continuation.hasStarted = true;

      // Constraint: keep the visitor's conditional request, so the origin can still answer 304.
      return context.next({ sendConditionalRequest: true });
    };

    try {
      return await this.deps.handler.handle(request, {
        clientIp: context.ip,
        next: origin,
        waitUntil: (work) => {
          context.waitUntil(work);
        },
      });
    } catch (error) {
      // Constraint: the origin is never called twice; after a failed continuation onError 'bypass' takes over.
      if (continuation.hasStarted) {
        throw error;
      }

      // Constraint: never break the customer's site; a host failure before the origin continues to it.
      return origin();
    }
  }
}
