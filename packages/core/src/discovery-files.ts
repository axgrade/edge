import { type DiscoveryFileEntry, type EdgeManifest } from './contract.js';
import { type DiscoveryTarget } from './discovery-responder.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { compositeKey } from './web/cache-key.js';
import { maxAgeOf } from './web/gateway-input.js';
import { sha256Hex } from './web/request-path.js';
import { type DiscoveryFile } from './web/responses.js';
import { discoveryBodyOf } from './web/sitemap-xml.js';
import { isWebMcpScript } from './web/web-mcp.js';

export interface DiscoveryFilesDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export interface CachedFile {
  file: DiscoveryFile;
  expiresAt: number;
}

export interface FileRefresh {
  manifest: EdgeManifest;
  cached: CachedFile | undefined;
}

export class DiscoveryFiles {
  private generationId = '';
  private readonly files = new Map<string, CachedFile>();
  private readonly downloads = new Map<
    string,
    Promise<DiscoveryFile | undefined>
  >();

  constructor(private readonly deps: DiscoveryFilesDeps) {}

  load(
    entry: DiscoveryFileEntry,
    { manifest, context }: DiscoveryTarget,
  ): Promise<DiscoveryFile | undefined> {
    // Order: a new generation drops every file of the previous one.
    if (manifest.generationId !== this.generationId) {
      this.files.clear();
      this.generationId = manifest.generationId;
    }

    const cached = this.files.get(entry.url);
    const refreshing = this.refresh(entry, { manifest, cached });

    context.waitUntil?.(refreshing);

    // Constraint: an expired file is served while it revalidates in the background; a failed download keeps it.
    return cached === undefined ? refreshing : Promise.resolve(cached.file);
  }

  private refresh(
    entry: DiscoveryFileEntry,
    { manifest, cached }: FileRefresh,
  ): Promise<DiscoveryFile | undefined> {
    if (
      cached !== undefined &&
      this.deps.config.clock.now() < cached.expiresAt
    ) {
      return Promise.resolve(cached.file);
    }

    // Constraint: one download per URL and generation at a time; a new generation never waits on an old download.
    const key = compositeKey([manifest.generationId, entry.url]);

    const running =
      this.downloads.get(key) ??
      this.download(entry, manifest).finally(() => this.downloads.delete(key));

    this.downloads.set(key, running);

    return running;
  }

  private async download(
    entry: DiscoveryFileEntry,
    { generationId, ttlSeconds }: EdgeManifest,
  ): Promise<DiscoveryFile | undefined> {
    const { config, gateway } = this.deps;

    const reply = await gateway.call({
      route: entry.url,
      timeoutMs: config.discoveryTimeoutMs,
      access: GatewayAccess.Public,
    });

    const body =
      reply?.status === 200
        ? discoveryBodyOf(entry.path, reply.text)
        : undefined;

    if (body === undefined) {
      return this.keepCached(entry.url);
    }

    // Constraint: only the script is loaded by browsers page after page, so only it is revalidated, by its own bytes.
    const etag = isWebMcpScript(entry.path)
      ? `"${await sha256Hex(body)}"`
      : undefined;

    const cached = {
      file: { body, contentType: entry.contentType, etag },
      // Constraint: the gateway's max-age, else the manifest's ttlSeconds, bounds how long a file is served unchecked.
      expiresAt:
        config.clock.now() + (maxAgeOf(reply?.headers) ?? ttlSeconds) * 1000,
    };

    // Constraint: a download that outlived its generation is served once but never cached into the next one.
    if (generationId === this.generationId) {
      this.files.set(entry.url, cached);
    }

    return cached.file;
  }

  private keepCached(url: string): DiscoveryFile | undefined {
    const cached = this.files.get(url);

    // Constraint: a failed revalidation keeps the expired file and asks again after manifestRetryMs.
    if (cached !== undefined) {
      cached.expiresAt =
        this.deps.config.clock.now() + this.deps.config.manifestRetryMs;
    }

    return cached?.file;
  }
}
