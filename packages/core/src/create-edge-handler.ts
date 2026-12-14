import { EdgeHandler } from './edge-handler.js';
import { GatewayClient } from './gateway-client.js';
import { ManifestStore } from './manifest-store.js';
import { MarkdownResponder } from './markdown-responder.js';
import { MemoryRepresentationCache } from './memory-cache.js';
import { type EdgeHandlerOptions, resolveConfig } from './options.js';
import { ProbeResponder } from './probe-responder.js';
import { RepresentationLoader } from './representation-loader.js';
import { VisitTelemetry } from './visit-telemetry.js';

export function createEdgeHandler(options: EdgeHandlerOptions): EdgeHandler {
  const config = resolveConfig(options);
  const gateway = new GatewayClient(config);

  const cache =
    options.cache ?? new MemoryRepresentationCache(config.cacheBytes);

  const telemetry = new VisitTelemetry({ config, gateway });
  const representations = new RepresentationLoader({ config, gateway, cache });

  return new EdgeHandler({
    manifests: new ManifestStore({ config, gateway }),
    probe: new ProbeResponder({ config, gateway }),
    markdown: new MarkdownResponder({ representations, telemetry }),
    telemetry,
  });
}
