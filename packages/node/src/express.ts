import { type RequestHandler } from 'express';
import { createNodeEdge } from './create-node-edge.js';
import { DEFAULTS } from './defaults.js';
import { continuesToOrigin } from './http/apply-decision.js';
import { OriginHold } from './http/origin-hold.js';
import { type NodeEdgeOptions } from './options.js';

// Constraint: Express calls a middleware with three positional arguments.
type ExpressArguments = Parameters<RequestHandler>;

export function axgrade(options: NodeEdgeOptions = {}): RequestHandler {
  const edge = createNodeEdge(options);

  if (edge === undefined) {
    return (...[, , next]: ExpressArguments) => {
      next();
    };
  }

  return async (...[request, response, next]: ExpressArguments) => {
    const origin = new OriginHold({
      native: response,
      start: () => {
        next();

        return undefined;
      },
      limitBytes: DEFAULTS.originHoldBytes,
      notFoundLimitBytes: DEFAULTS.notFoundHoldBytes,
    });

    const decision = await edge.route(
      {
        incoming: request,
        method: request.method,
        url: request.originalUrl,
        protocol: request.protocol,
        trustedHostname: request.hostname,
        clientIp: request.ip,
      },
      origin,
    );

    if (continuesToOrigin(response, decision)) {
      next();
    }
  };
}
