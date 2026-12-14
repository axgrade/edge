import { createEdgeHandler } from '@axgrade/edge-core';
import { NO_ROUTE_STATUS } from './contract.js';
import {
  type AxgradeOptions,
  optionsFromEnv,
  resolveConfig,
} from './options.js';

export type RouteHandler = (request: Request) => Promise<Response>;

const noRoute = (): Promise<Response> =>
  Promise.resolve(new Response(null, { status: NO_ROUTE_STATUS }));

export function axgradeDiscoveryRoute(
  options: AxgradeOptions = optionsFromEnv(),
): RouteHandler {
  const config = resolveConfig(options);

  if (config === undefined) {
    return noRoute;
  }

  const edge = createEdgeHandler(config);

  // Constraint: Next reaches this route only when no page, public file or more specific route owns the path,
  // so the origin's answer the core asks for is a 404 and the core serves the manifest's file in its place.
  return (request) => edge.handle(request, { next: noRoute });
}
