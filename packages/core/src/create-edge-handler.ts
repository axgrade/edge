import { AgentClassifier } from './agent-classifier.js';
import { DiscoveryResponder } from './discovery-responder.js';
import { EdgeHandler } from './edge-handler.js';
import { GatewayClient } from './gateway-client.js';
import { ManifestStore } from './manifest-store.js';
import { MarkdownResponder } from './markdown-responder.js';
import { McpOriginReporter } from './mcp-origin-reporter.js';
import { McpProxy } from './mcp-proxy.js';
import { MemoryRepresentationCache } from './memory-cache.js';
import { OperatorDirectoryStore } from './operator-directory-store.js';
import { type EdgeHandlerOptions, resolveConfig } from './options.js';
import { ProbeResponder } from './probe-responder.js';
import { RepresentationLoader } from './representation-loader.js';
import { StepAside } from './step-aside.js';
import { VisitBatchSender } from './visit-batch-sender.js';
import { VisitTelemetry } from './visit-telemetry.js';

export function createEdgeHandler(options: EdgeHandlerOptions): EdgeHandler {
  const config = resolveConfig(options);
  const gateway = new GatewayClient(config);
  const stepAside = new StepAside({ clock: config.clock });

  const cache =
    options.cache ?? new MemoryRepresentationCache(config.cacheBytes);

  const representations = new RepresentationLoader({ config, gateway, cache });

  const classifier = new AgentClassifier({
    config,
    directories: new OperatorDirectoryStore({ config, gateway, cache }),
  });

  return new EdgeHandler({
    manifests: new ManifestStore({ config, gateway, stepAside }),
    probe: new ProbeResponder({ config, gateway }),
    discovery: new DiscoveryResponder({ config, gateway, classifier }),
    markdown: new MarkdownResponder({ representations, stepAside }),
    mcp: new McpProxy({
      config,
      origins: new McpOriginReporter({ config, gateway }),
    }),
    telemetry: new VisitTelemetry({
      config,
      sender: new VisitBatchSender({ config, gateway, stepAside }),
    }),
    classifier,
  });
}
