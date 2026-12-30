import { AgentClassifier } from './agent-classifier.js';
import { DiscoveryFiles } from './discovery-files.js';
import { DiscoveryOrigins } from './discovery-origins.js';
import { DiscoveryResponder } from './discovery-responder.js';
import { EdgeHandler } from './edge-handler.js';
import { OriginReportRoute } from './enums/origin-report.enum.js';
import { GatewayClient } from './gateway-client.js';
import { InstallationToken } from './installation-token.js';
import { ManifestStore } from './manifest-store.js';
import { MarkdownResponder } from './markdown-responder.js';
import { McpProxy } from './mcp-proxy.js';
import { MemoryRepresentationCache } from './memory-cache.js';
import { OperatorDirectoryStore } from './operator-directory-store.js';
import { type EdgeHandlerOptions, resolveConfig } from './options.js';
import { OriginReporter } from './origin-reporter.js';
import { ProbeResponder } from './probe-responder.js';
import { RepresentationLoader } from './representation-loader.js';
import { StepAside } from './step-aside.js';
import { VisitBatchSender } from './visit-batch-sender.js';
import { VisitTelemetry } from './visit-telemetry.js';

export function createEdgeHandler(options: EdgeHandlerOptions): EdgeHandler {
  const config = resolveConfig(options);
  const { identity } = options;

  const gateway = new GatewayClient(
    config,
    identity && new InstallationToken({ config, identity }),
  );

  const stepAside = new StepAside({ clock: config.clock });

  const cache =
    options.cache ?? new MemoryRepresentationCache(config.cacheBytes);

  const representations = new RepresentationLoader({ config, gateway, cache });

  const classifier = new AgentClassifier({
    config,
    directories: new OperatorDirectoryStore({ config, gateway, cache }),
  });

  const manifests = new ManifestStore({ config, gateway, stepAside });

  return new EdgeHandler({
    manifests,
    probe: new ProbeResponder({ config, gateway, manifests }),
    discovery: new DiscoveryResponder({
      config,
      files: new DiscoveryFiles({ config, gateway }),
      classifier,
      origins: new DiscoveryOrigins(
        new OriginReporter({
          config,
          gateway,
          route: OriginReportRoute.Discovery,
        }),
      ),
    }),
    markdown: new MarkdownResponder({ representations, stepAside }),
    mcp: new McpProxy({
      config,
      origins: new OriginReporter({
        config,
        gateway,
        route: OriginReportRoute.Mcp,
      }),
    }),
    telemetry: new VisitTelemetry({
      config,
      sender: new VisitBatchSender({ config, gateway, stepAside }),
    }),
    classifier,
  });
}
