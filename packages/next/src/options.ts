import {
  type EdgeHandlerOptions,
  type InstallationIdentity,
} from '@axgrade/edge-core';
import {
  DEPLOYMENT_ENV,
  EDGE_BUILD,
  ENV,
  REAL_IP_HEADER,
  VERCEL_ENV,
} from './contract.js';

export interface AxgradeOptions {
  key?: string | undefined;
  gatewayUrl?: string | undefined;
  hosts?: readonly string[] | undefined;
  installation?: string | undefined;
  domainProof?: string | undefined;
}

export function isVercel(): boolean {
  return process.env[VERCEL_ENV.name] === VERCEL_ENV.value;
}

export function keylessInstallationOf({
  key = process.env[ENV.key],
  installation,
}: AxgradeOptions): string | undefined {
  const deployment =
    process.env[DEPLOYMENT_ENV.name] ?? DEPLOYMENT_ENV.production;

  // Constraint: a key always wins, and a preview or a local run never speaks for the site.
  return key || deployment !== DEPLOYMENT_ENV.production
    ? undefined
    : installation;
}

export function clientIpFrom(request: Request): string | undefined {
  // Constraint: Vercel sets x-real-ip itself and a visitor cannot forge it; on any other host the header is client-controlled, so no IP is passed.
  return isVercel()
    ? (request.headers.get(REAL_IP_HEADER) ?? undefined)
    : undefined;
}

export function hostsOf(options: AxgradeOptions): readonly string[] {
  return (options.hosts ?? []).map((host) => host.trim().toLowerCase());
}

export function resolveConfig(
  options: AxgradeOptions,
  identity?: InstallationIdentity,
): EdgeHandlerOptions | undefined {
  const key = options.key ?? process.env[ENV.key];
  const gatewayUrl = options.gatewayUrl ?? process.env[ENV.gatewayUrl];

  // Constraint: without an edge key or an installation AxGrade stays off and every request goes to the customer's code.
  if (!key && identity === undefined) {
    return undefined;
  }

  const config = {
    ...(key ? { key } : { identity }),
    ...EDGE_BUILD,
  };

  return gatewayUrl ? { ...config, gatewayUrl } : config;
}
