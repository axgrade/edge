import { createEdgeHandler } from '@axgrade/edge-core';
import { type NextMiddleware, NextResponse } from 'next/server.js';
import { AxgradeMiddleware } from './axgrade-middleware.js';
import {
  type AxgradeOptions,
  optionsFromEnv,
  resolveConfig,
} from './options.js';

export function withAxgrade(
  middleware?: NextMiddleware,
  options: AxgradeOptions = optionsFromEnv(),
): NextMiddleware {
  const config = resolveConfig(options);

  if (config === undefined) {
    return middleware ?? (() => NextResponse.next());
  }

  const host = new AxgradeMiddleware({
    edge: createEdgeHandler(config),
    middleware,
  });

  return (request, event) => host.handle(request, event);
}
