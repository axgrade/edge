import type { AgentClassifier } from './agent-classifier.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
  MARKDOWN_TWIN,
} from './contract.js';
import type { Respond } from './decision.js';
import type { DiscoveryOrigins } from './discovery-origins.js';
import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import type { GatewayClient } from './gateway-client.js';
import type { EdgeConfig } from './options.js';
import type { EdgeContext } from './ports.js';
import { discoveryBodyOf } from './web/gateway-input.js';
import { isHomeMarkdownRequest } from './web/negotiate.js';
import {
  bodyBytesOf,
  type DiscoveryFile,
  discoveryResponse,
} from './web/responses.js';
import { type VisitRecord } from './web/visit-event.js';

export interface DiscoveryResponderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  classifier: AgentClassifier;
  origins: DiscoveryOrigins;
}

export interface DiscoveryTarget {
  manifest: EdgeManifest;
  context: EdgeContext;
}

export interface FileLoad {
  entry: DiscoveryFileEntry;
  generationId: string;
}

export class DiscoveryResponder {
  private generationId = '';
  private readonly files = new Map<string, DiscoveryFile>();

  constructor(private readonly deps: DiscoveryResponderDeps) {}

  async answer(
    request: Request,
    { manifest, context }: DiscoveryTarget,
  ): Promise<Respond | undefined> {
    const isHomeMarkdown = isHomeMarkdownRequest(request);
    const { hostname, pathname } = new URL(request.url);

    // Constraint: the home asked for markdown is served the /index.md file.
    const entry = manifest.files.find(
      ({ path }) => path === (isHomeMarkdown ? MARKDOWN_TWIN.root : pathname),
    );

    // Constraint: the home asked for markdown is never sent to the origin, whose home is html.
    const origin =
      entry === undefined || isHomeMarkdown
        ? undefined
        : await context.next(request);

    const file =
      entry &&
      (await this.replacing(origin, {
        entry,
        generationId: manifest.generationId,
      }));

    // Constraint: any request may carry a new manifest or a due interval to the report.
    this.deps.origins.observe(
      { host: hostname, files: manifest.files, context },
      entry &&
        origin && {
          path: entry.path,
          originStatus: origin.status,
          isServed: file !== undefined,
        },
    );

    if (file === undefined) {
      return origin && { kind: DecisionKind.Respond, response: origin };
    }

    return {
      kind: DecisionKind.Respond,
      response: discoveryResponse(request, { ...file, isHomeMarkdown }),
      visit: {
        ...(await this.visitOf(request, { manifest, context })),
        bytes: bodyBytesOf(request, file.body),
      },
    };
  }

  private async replacing(
    origin: Response | undefined,
    { entry, generationId }: FileLoad,
  ): Promise<DiscoveryFile | undefined> {
    // Constraint: the origin's own file wins; ours only replaces its 404, and any failure keeps the origin answer.
    const file =
      origin === undefined || origin.status === 404
        ? await this.load(entry, generationId)
        : undefined;

    if (file !== undefined) {
      await origin?.body?.cancel();
    }

    return file;
  }

  private async visitOf(
    request: Request,
    target: DiscoveryTarget,
  ): Promise<VisitRecord> {
    return {
      htmlPath: new URL(request.url).pathname,
      classification: await this.deps.classifier.classify(request, target),
      representation: AgentVisitRepresentation.File,
      bytes: 0,
    };
  }

  private async load(
    entry: DiscoveryFileEntry,
    generationId: string,
  ): Promise<DiscoveryFile | undefined> {
    // Order: a new generation drops every file of the previous one.
    if (generationId !== this.generationId) {
      this.files.clear();
      this.generationId = generationId;
    }

    const file = this.files.get(entry.url) ?? (await this.download(entry));

    // Constraint: a download that outlived its generation is served once but never cached into the next one.
    if (file !== undefined && generationId === this.generationId) {
      this.files.set(entry.url, file);
    }

    return file;
  }

  private async download({
    path,
    url,
    contentType,
  }: DiscoveryFileEntry): Promise<DiscoveryFile | undefined> {
    const { config, gateway } = this.deps;

    const reply = await gateway.call({
      route: url,
      timeoutMs: config.discoveryTimeoutMs,
      access: GatewayAccess.Public,
    });

    const body =
      reply?.status === 200 ? discoveryBodyOf(path, reply.text) : undefined;

    return body === undefined ? undefined : { body, contentType };
  }
}
