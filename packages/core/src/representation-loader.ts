import { type EdgeManifest, GATEWAY_PATH, HEADER } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext, type RepresentationCache } from './ports.js';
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
  context: EdgeContext;
}

export interface CacheWrite {
  key: string;
  markdown: string;
  context: EdgeContext;
}

export class RepresentationLoader {
  constructor(private readonly deps: RepresentationLoaderDeps) {}

  async load(target: RepresentationTarget): Promise<string | undefined> {
    const key = cacheKeyOf(target);

    // Constraint: a failing cache is a miss or a skipped write, never a failed answer.
    const cached = await this.deps.cache.get(key).catch(() => undefined);

    if (cached !== undefined) {
      return cached;
    }

    const markdown = await this.download(target);

    if (markdown !== undefined) {
      await this.store({ key, markdown, context: target.context });
    }

    return markdown;
  }

  private async store({ key, markdown, context }: CacheWrite): Promise<void> {
    const stored = this.deps.cache.put(key, markdown).catch(() => undefined);

    // Order: the write runs after the response when the runtime can wait for it.
    if (context.waitUntil === undefined) {
      await stored;

      return;
    }

    context.waitUntil(stored);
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
