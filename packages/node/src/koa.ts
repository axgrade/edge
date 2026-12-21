import { once } from 'node:events';
import { type Middleware } from 'koa';
import { CLOSE_EVENT } from './contract.js';
import { createNodeEdge } from './create-node-edge.js';
import { DEFAULTS } from './defaults.js';
import { NodeDecisionKind } from './enums/node-decision-kind.enum.js';
import { continuesToOrigin } from './http/apply-decision.js';
import { OriginHold } from './http/origin-hold.js';
import { type NodeEdgeOptions } from './options.js';

export function axgradeKoa(options: NodeEdgeOptions = {}): Middleware {
  const edge = createNodeEdge(options);

  if (edge === undefined) {
    return (_context, next) => next();
  }

  return async (context, next) => {
    let downstream: Promise<unknown> = Promise.resolve();

    const origin = new OriginHold({
      native: context.res,
      start: () => {
        downstream = next();

        return downstream.then(() => context.status);
      },
      limitBytes: DEFAULTS.originHoldBytes,
      notFoundLimitBytes: DEFAULTS.notFoundHoldBytes,
    });

    const decision = await edge.route(
      {
        incoming: context.req,
        method: context.method,
        url: context.originalUrl,
        protocol: context.protocol,
        trustedHostname: context.hostname,
        clientIp: context.ip,
      },
      origin,
    );

    if (continuesToOrigin(context.res, decision)) {
      await next();

      return;
    }

    // Order: a relayed event stream is still open; Koa answers nothing once it has closed.
    if (decision.kind === NodeDecisionKind.Stream) {
      await once(context.res, CLOSE_EVENT);
    }

    // Order: an error thrown downstream still reaches Koa's own error handling.
    await downstream;
  };
}
