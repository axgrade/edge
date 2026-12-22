import { type EdgeManifest, GATEWAY_PATH, HEADER } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import type { GatewayClient } from './gateway-client.js';
import type { EdgeConfig } from './options.js';
import type { EdgeContext, RepresentationCache } from './ports.js';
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

export interface LoadedRepresentation {
  markdown?: string | undefined;
  // Constraint: ADR-287 §6 — the gateway already serves another generation of this installation.
  isManifestOutdated?: boolean;
}

export interface CacheWrite {
  key: string;
  markdown: string;
  context: EdgeContext;
}

export class RepresentationLoader {
  constructor(private readonly deps: RepresentationLoaderDeps) {}

  async load(target: RepresentationTarget): Promise<LoadedRepresentation> {
    const key = cacheKeyOf(target);

    // Constraint: a failing cache is a miss or a skipped write, never a failed answer.
    const cached = await this.deps.cache.get(key).catch(() => undefined);

    if (cached !== undefined) {
      return { markdown: cached };
    }

    const loaded = await this.download(target);
    const { markdown } = loaded;

    if (markdown !== undefined) {
      await this.store({ key, markdown, context: target.context });
    }

    return loaded;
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
  }: RepresentationTarget): Promise<LoadedRepresentation> {
    const { config, gateway } = this.deps;

    const reply = await gateway.call({
      route: GATEWAY_PATH.representations + pathHash,
      query: { host, format: RepresentationFormat.Markdown },
      timeoutMs: config.representationTimeoutMs,
      access: GatewayAccess.Revocable,
    });

    // Constraint: ADR-287 §6 — a representation of another tenant or generation is neither served nor cached.
    if (
      reply?.status !== 200 ||
      reply.headers.get(HEADER.installation) !== manifest.installationId
    ) {
      return {};
    }

    return reply.headers.get(HEADER.generation) === manifest.generationId
      ? { markdown: reply.text }
      : { isManifestOutdated: true };
  }
}
