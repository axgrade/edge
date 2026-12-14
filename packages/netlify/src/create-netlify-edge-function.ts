import { createEdgeHandler } from '@axgrade/edge-core';
import {
  BUILD,
  GATEWAY_URL_VARIABLE,
  KEY_VARIABLE,
  RUNTIME,
  VERSION,
} from './contract.js';
import { NetlifyEdgeFunction } from './netlify-edge-function.js';
import { type NetlifyContext, type NetlifyEnvironment } from './options.js';

export type NetlifyEdgeFunctionHandler = (
  request: Request,
  context: NetlifyContext,
) => Promise<Response>;

export function createNetlifyEdgeFunction(
  env: NetlifyEnvironment,
): NetlifyEdgeFunctionHandler {
  const key = env.get(KEY_VARIABLE);

  // Constraint: never break the customer's site; without a key every request continues untouched.
  if (key === undefined || key.length === 0) {
    return (_request, context) =>
      context.next({ sendConditionalRequest: true });
  }

  const gatewayUrl = env.get(GATEWAY_URL_VARIABLE);

  const edgeFunction = new NetlifyEdgeFunction({
    handler: createEdgeHandler({
      key,
      // Constraint: an unset gateway URL is left out, so the core applies its default.
      ...(gatewayUrl === undefined ? {} : { gatewayUrl }),
      runtime: RUNTIME,
      version: VERSION,
      build: BUILD,
    }),
  });

  return (request, context) => edgeFunction.handle(request, context);
}
