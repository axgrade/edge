import { createEdgeHandler } from '@axgrade/edge-core';
import { type NextMiddleware, NextResponse } from 'next/server.js';
import { AxgradeMiddleware } from './axgrade-middleware.js';
import { type AxgradeOptions, hostsOf, resolveConfig } from './options.js';

export function withAxgrade(
  middleware?: NextMiddleware,
  options: AxgradeOptions = {},
): NextMiddleware {
  const config = resolveConfig(options);

  if (config === undefined) {
    return middleware ?? (() => NextResponse.next());
  }

  const host = new AxgradeMiddleware({
    edge: createEdgeHandler(config),
    middleware,
    hosts: hostsOf(options),
    fetchOrigin: (request, init) => fetch(request, init),
  });

  return (request, event) => host.handle(request, event);
}
