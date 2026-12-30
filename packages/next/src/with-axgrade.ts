import { createEdgeHandler, domainProofResponse } from '@axgrade/edge-core';
import { type NextMiddleware, NextResponse } from 'next/server.js';
import {
  AxgradeMiddleware,
  type CustomerAnswer,
  type CustomerMiddleware,
} from './axgrade-middleware.js';
import {
  type AxgradeOptions,
  hostsOf,
  keylessInstallationOf,
  resolveConfig,
} from './options.js';
import { siteUrl } from './site-request.js';
import { VercelIdentity } from './vercel-identity.js';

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
  const { domainProof } = options;

  const site = siteMiddleware(customer, options);

  if (!domainProof) {
    return site;
  }

  const hosts = hostsOf(options);

  // Order: the proof is public text the site itself published, so it goes out before the customer's middleware, whose
  // login or language redirect would otherwise hide it.
  return (request, event) => {
    const url = siteUrl(request, hosts);

    const proof =
      url &&
      domainProofResponse({ method: request.method, url, domainProof, hosts });

    return proof ?? site(request, event);
  };
}

function siteMiddleware(
  middleware: CustomerMiddleware | undefined,
  options: AxgradeOptions,
): CustomerMiddleware {
  const installation = keylessInstallationOf(options);
  const identity = installation ? new VercelIdentity(installation) : undefined;
  const config = resolveConfig(options, identity);

  if (config === undefined) {
    return middleware ?? (() => NextResponse.next());
  }

  const host = new AxgradeMiddleware({
    edge: createEdgeHandler(config),
    identity,
    middleware,
    hosts: hostsOf(options),
    fetchOrigin: (request, init) => fetch(request, init),
  });

  return (request, event) => host.handle(request, event);
}
