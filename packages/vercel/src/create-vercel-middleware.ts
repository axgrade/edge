import { createEdgeHandler, domainProofResponse } from '@axgrade/edge-core';
import { next } from '@vercel/functions/middleware';
import {
  DEPLOYMENT_VARIABLE,
  EDGE_BUILD,
  GATEWAY_URL_VARIABLE,
  KEY_VARIABLE,
  PRODUCTION,
} from './contract.js';
import {
  type VercelEnvironment,
  type VercelMiddlewareOptions,
  type VercelRequestContext,
} from './options.js';
import { VercelIdentity } from './vercel-identity.js';
import { VercelMiddleware } from './vercel-middleware.js';

export type VercelMiddlewareFunction = (
  request: Request,
  context: VercelRequestContext,
) => Promise<Response>;

interface Credential {
  key?: string;
  identity?: VercelIdentity;
}

const origin = () => Promise.resolve(next());

export function createVercelMiddleware(
  env: VercelEnvironment,
  options: VercelMiddlewareOptions = {},
): VercelMiddlewareFunction {
  const { domainProof } = options;

  const hosts = (options.hosts ?? []).map((host) => host.trim().toLowerCase());
  const credential = credentialOf(env, options.installation);

  // Constraint: on Vercel the origin is reached by returning next(). Never break the customer's site: without a key or an installation every request continues untouched.
  const site = credential ? connectedMiddleware(env, credential) : origin;

  return async (request, context) => {
    const { method } = request;

    const url = new URL(request.url);

    const proof = domainProof
      ? domainProofResponse({ method, url, domainProof, hosts })
      : undefined;

    // Constraint: with verified hosts configured, any other host passes through, as in the Next.js host.
    const isServed = hosts.length === 0 || hosts.includes(url.hostname);

    return proof ?? (isServed ? site(request, context) : origin());
  };
}

function credentialOf(
  env: VercelEnvironment,
  installation: string | undefined,
): Credential | undefined {
  const key = env[KEY_VARIABLE];
  const deployment = env[DEPLOYMENT_VARIABLE] ?? PRODUCTION;

  if (key) {
    return { key };
  }

  // Constraint: a preview or a local run never speaks for the site.
  return installation && deployment === PRODUCTION
    ? { identity: new VercelIdentity(installation) }
    : undefined;
}

function connectedMiddleware(
  env: VercelEnvironment,
  credential: Credential,
): VercelMiddlewareFunction {
  const gatewayUrl = env[GATEWAY_URL_VARIABLE];

  const middleware = new VercelMiddleware({
    handler: createEdgeHandler({
      ...credential,
      // Constraint: an unset gateway URL is left out, so the core applies its default.
      ...(gatewayUrl === undefined ? {} : { gatewayUrl }),
      ...EDGE_BUILD,
    }),
    identity: credential.identity,
    origin,
    fetchOrigin: (request, init) => fetch(request, init),
  });

  return (request, context) => middleware.handle(request, context);
}
