import { type EdgeHandlerOptions } from '@axgrade/edge-core';
import { ENV, HOST_BUILD, HOST_VERSION, RUNTIME } from './contract.js';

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
    runtime: RUNTIME,
    version: HOST_VERSION,
    build: HOST_BUILD,
  };

  return gatewayUrl ? { ...identity, gatewayUrl } : identity;
}
