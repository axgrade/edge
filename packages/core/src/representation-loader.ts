import { type EdgeManifest, GATEWAY_PATH, HEADER } from './contract.js';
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
}

export interface Representation {
  markdown: string;
  isCached: boolean;
}

export class RepresentationLoader {
  constructor(private readonly deps: RepresentationLoaderDeps) {}

  async load(
    target: RepresentationTarget,
  ): Promise<Representation | undefined> {
    const key = cacheKeyOf(target);
    const cached = await this.deps.cache.get(key);

    if (cached !== undefined) {
      return { markdown: cached, isCached: true };
    }

    const markdown = await this.download(target);

    if (markdown === undefined) {
      return undefined;
    }

    await this.deps.cache.put(key, markdown);

    return { markdown, isCached: false };
  }

  private async download({
    manifest,
    host,
    htmlPath,
  }: RepresentationTarget): Promise<string | undefined> {
    const reply = await this.deps.gateway.call({
      route: GATEWAY_PATH.representation,
      query: { host, path: htmlPath, format: RepresentationFormat.Markdown },
      timeoutMs: this.deps.config.representationTimeoutMs,
    });

    // Constraint: ADR-287 §6 — a representation of another tenant or generation is neither served nor cached.
    const isOwn =
      reply?.headers.get(HEADER.installation) === manifest.installationId &&
      reply.headers.get(HEADER.generation) === manifest.generationId;

    return isOwn ? reply.text : undefined;
  }
}
