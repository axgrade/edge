import { type EdgeManifest, GATEWAY_PATH, HEADER } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type RepresentationCache } from './ports.js';
import { cacheKeyOf } from './web/cache-key.js';

export interface RepresentationLoaderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  cache: RepresentationCache;
}

export interface RepresentationTarget {
  manifest: EdgeManifest;
  host: string;
  htmlPath: string;
  pathHash: string;
}

export class RepresentationLoader {
  constructor(private readonly deps: RepresentationLoaderDeps) {}

  async load(target: RepresentationTarget): Promise<string | undefined> {
    const key = cacheKeyOf(target);
    const cached = await this.deps.cache.get(key);

    if (cached !== undefined) {
      return cached;
    }

    const markdown = await this.download(target);

    if (markdown === undefined) {
      return undefined;
    }

    await this.deps.cache.put(key, markdown);

    return markdown;
  }

  private async download({
    manifest,
    host,
    pathHash,
  }: RepresentationTarget): Promise<string | undefined> {
    const { config, gateway } = this.deps;

    const reply = await gateway.call({
      route: GATEWAY_PATH.representations + pathHash,
      query: { host, format: RepresentationFormat.Markdown },
      timeoutMs: config.representationTimeoutMs,
      access: GatewayAccess.Revocable,
    });

    // Constraint: ADR-287 §6 — a representation of another tenant or generation is neither served nor cached.
    const isOwn =
      reply?.status === 200 &&
      reply.headers.get(HEADER.installation) === manifest.installationId &&
      reply.headers.get(HEADER.generation) === manifest.generationId;

    return isOwn ? reply.text : undefined;
  }
}
