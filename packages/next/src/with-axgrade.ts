import { createEdgeHandler } from '@axgrade/edge-core';
import { type NextMiddleware, NextResponse } from 'next/server.js';
import {
  AxgradeMiddleware,
  type CustomerAnswer,
  type CustomerMiddleware,
} from './axgrade-middleware.js';
import { type AxgradeOptions, hostsOf, resolveConfig } from './options.js';

// Constraint: libraries type the parameters of their middleware in their own way (next-auth), while Next.js calls any function a middleware file exports; `never` accepts them all.
type LibraryMiddleware = (request: never, event: never) => CustomerAnswer;

// Order: the type of Next.js comes first, so an inline function still gets its parameter types.
export function withAxgrade(
  middleware?: NextMiddleware,
  options?: AxgradeOptions,
): NextMiddleware;
export function withAxgrade(
  middleware: LibraryMiddleware,
  options?: AxgradeOptions,
): NextMiddleware;
export function withAxgrade(
  customer?: NextMiddleware | LibraryMiddleware,
  options: AxgradeOptions = {},
): CustomerMiddleware {
  const middleware: CustomerMiddleware | undefined = customer;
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
