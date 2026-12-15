import { type EdgeHandlerOptions } from '@axgrade/edge-core';
import { EDGE_BUILD, ENV, REAL_IP_HEADER, VERCEL_ENV } from './contract.js';

export interface AxgradeOptions {
  key?: string | undefined;
  gatewayUrl?: string | undefined;
}

export function optionsFromEnv(): AxgradeOptions {
  return {
    key: process.env[ENV.key],
    gatewayUrl: process.env[ENV.gatewayUrl],
  };
}

export function clientIpFrom(request: Request): string | undefined {
  // Constraint: Vercel sets x-real-ip itself and a visitor cannot forge it; on any other host the header is client-controlled, so no IP is passed.
  return process.env[VERCEL_ENV.name] === VERCEL_ENV.value
    ? (request.headers.get(REAL_IP_HEADER) ?? undefined)
    : undefined;
}

export function resolveConfig(
  options: AxgradeOptions,
): EdgeHandlerOptions | undefined {
  const { key, gatewayUrl } = options;

  // Constraint: without an edge key AxGrade stays off and every request goes to the customer's code.
  if (!key) {
    return undefined;
  }

  const identity = {
    key,
    ...EDGE_BUILD,
  };

  return gatewayUrl ? { ...identity, gatewayUrl } : identity;
}
