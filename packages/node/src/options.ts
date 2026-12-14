import { type EdgeHandlerOptions } from '@axgrade/edge-core';
import { ENV, HOST_BUILD, HOST_VERSION, RUNTIME } from './contract.js';

export interface NodeEdgeOptions {
  key?: string;
  gatewayUrl?: string;
  hosts?: readonly string[];
}

export interface NodeEdgeConfig {
  edge: EdgeHandlerOptions | undefined;
  hosts: readonly string[];
}

export function resolveConfig(options: NodeEdgeOptions): NodeEdgeConfig {
  const key = options.key ?? process.env[ENV.key];
  const gatewayUrl = options.gatewayUrl ?? process.env[ENV.gatewayUrl];
  const hosts = (options.hosts ?? []).map((host) => host.trim().toLowerCase());

  // Constraint: without an edge key the host stays off and passes everything through.
  if (!key) {
    return { edge: undefined, hosts };
  }

  return {
    edge: {
      key,
      ...(gatewayUrl && { gatewayUrl }),
      runtime: RUNTIME,
      version: HOST_VERSION,
      build: HOST_BUILD,
    },
    hosts,
  };
}
