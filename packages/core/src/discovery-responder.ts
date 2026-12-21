import { type AgentClassifier } from './agent-classifier.js';
import { type DiscoveryFileEntry, type EdgeManifest } from './contract.js';
import { type Respond } from './decision.js';
import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { discoveryBodyOf } from './web/gateway-input.js';
import {
  bodyBytesOf,
  type DiscoveryFile,
  discoveryResponse,
} from './web/responses.js';

export interface DiscoveryResponderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  classifier: AgentClassifier;
}

export interface DiscoveryTarget {
  manifest: EdgeManifest;
  context: EdgeContext;
}

export class DiscoveryResponder {
  private generationId = '';
  private readonly files = new Map<string, DiscoveryFile>();

  constructor(private readonly deps: DiscoveryResponderDeps) {}

  async answer(
    request: Request,
    { manifest, context }: DiscoveryTarget,
  ): Promise<Respond | undefined> {
    const { pathname } = new URL(request.url);
    const entry = manifest.files.find(({ path }) => path === pathname);

    if (entry === undefined) {
      return undefined;
    }

    const origin = await context.next(request);

    // Constraint: the origin's own file wins; ours only replaces its 404, and any failure keeps the origin answer.
    const file =
      origin.status === 404
        ? await this.load(entry, manifest.generationId)
        : undefined;

    if (file === undefined) {
      return { kind: DecisionKind.Respond, response: origin };
    }

    await origin.body?.cancel();

    return {
      kind: DecisionKind.Respond,
      response: discoveryResponse(request, file),
      visit: {
        htmlPath: pathname,
        classification: await this.deps.classifier.classify(request, {
          manifest,
          context,
        }),
        representation: AgentVisitRepresentation.File,
        bytes: bodyBytesOf(request, file.body),
      },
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
