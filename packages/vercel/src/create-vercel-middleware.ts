import { createEdgeHandler } from '@axgrade/edge-core';
import { next } from '@vercel/functions/middleware';
import {
  BUILD,
  GATEWAY_URL_VARIABLE,
  KEY_VARIABLE,
  RUNTIME,
  VERSION,
} from './contract.js';
import {
  type VercelEnvironment,
  type VercelRequestContext,
} from './options.js';
import { VercelMiddleware } from './vercel-middleware.js';

export type VercelMiddlewareFunction = (
  request: Request,
  context: VercelRequestContext,
) => Promise<Response>;

export function createVercelMiddleware(
  env: VercelEnvironment,
): VercelMiddlewareFunction {
  // Constraint: on Vercel the origin is reached by returning next(); the request continues unchanged.
  const origin = () => Promise.resolve(next());
  const key = env[KEY_VARIABLE];

  // Constraint: never break the customer's site; without a key every request continues untouched.
  if (key === undefined || key.length === 0) {
    return origin;
  }

  const gatewayUrl = env[GATEWAY_URL_VARIABLE];

  const middleware = new VercelMiddleware({
    handler: createEdgeHandler({
      key,
      // Constraint: an unset gateway URL is left out, so the core applies its default.
      ...(gatewayUrl === undefined ? {} : { gatewayUrl }),
      runtime: RUNTIME,
      version: VERSION,
      build: BUILD,
    }),
    origin,
    fetchOrigin: (request) => fetch(request),
  });

  return (request, context) => middleware.handle(request, context);
}
