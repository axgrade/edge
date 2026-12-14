import {
  type EdgeManifest,
  GATEWAY_PATH,
  HEADER,
  MARKDOWN_FORMAT,
} from './contract.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type RepresentationCache } from './ports.js';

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
    const key = this.keyOf(target);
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

  private keyOf({ manifest, host, htmlPath }: RepresentationTarget): string {
    // Constraint: ADR-287 §6 — tenant and generation in the key, so no cross-tenant or stale hit.
    return [
      manifest.installationId,
      host,
      htmlPath,
      manifest.generationId,
      MARKDOWN_FORMAT,
    ].join('|');
  }

  private async download({
    manifest,
    host,
    htmlPath,
  }: RepresentationTarget): Promise<string | undefined> {
    const query = new URLSearchParams({
      host,
      path: htmlPath,
      format: MARKDOWN_FORMAT,
    });
    const reply = await this.deps.gateway.call({
      path: `${GATEWAY_PATH.representation}?${query.toString()}`,
      timeoutMs: this.deps.config.representationTimeoutMs,
    });
    // Constraint: ADR-287 §6 — a representation of another tenant or generation is neither served nor cached.
    const isOwn =
      reply?.headers.get(HEADER.installation) === manifest.installationId &&
      reply.headers.get(HEADER.generation) === manifest.generationId;

    return isOwn ? reply.text : undefined;
  }
}
