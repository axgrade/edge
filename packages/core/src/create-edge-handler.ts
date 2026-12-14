import { EdgeHandler } from './edge-handler.js';
import { GatewayClient } from './gateway-client.js';
import { ManifestStore } from './manifest-store.js';
import { MemoryRepresentationCache } from './memory-cache.js';
import { type EdgeHandlerOptions, resolveConfig } from './options.js';
import { RepresentationLoader } from './representation-loader.js';
import { VisitTelemetry } from './visit-telemetry.js';

export function createEdgeHandler(options: EdgeHandlerOptions): EdgeHandler {
  const config = resolveConfig(options);
  const gateway = new GatewayClient(config);
  const cache =
    options.cache ?? new MemoryRepresentationCache(config.cacheBytes);

  return new EdgeHandler({
    config,
    gateway,
    manifests: new ManifestStore({ config, gateway }),
    representations: new RepresentationLoader({ config, gateway, cache }),
    telemetry: new VisitTelemetry({ config, gateway }),
  });
}
