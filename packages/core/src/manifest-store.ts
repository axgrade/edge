import { type EdgeManifest, GATEWAY_PATH, HEADER } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { ManifestFreshness } from './enums/manifest-freshness.enum.js';
import type { GatewayClient, GatewayReply } from './gateway-client.js';
import type { EdgeConfig } from './options.js';
import type { EdgeContext } from './ports.js';
import { SingleFlight } from './single-flight.js';
import type { StepAside } from './step-aside.js';
import { parseManifest } from './web/gateway-input.js';
import { waitAtMost } from './web/wait.js';

export interface ManifestStoreDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  stepAside: StepAside;
}

export class ManifestStore {
  private manifest: EdgeManifest | undefined;
  private etag: string | undefined;
  private fetchedAt = 0;
  private retryAt = 0;
  private replaceAt = 0;
  private readonly refreshing = new SingleFlight();

  constructor(private readonly deps: ManifestStoreDeps) {}

  async read(
    context: EdgeContext,
    isAgentOnly = false,
  ): Promise<EdgeManifest | undefined> {
    if (this.deps.gateway.isRevoked()) {
      this.refreshInBackground(context);

      return undefined;
    }

    const freshness = this.freshness();

    if (freshness === ManifestFreshness.Stale) {
      this.refreshInBackground(context);
    }

    // Constraint: a request only agents make (a discovery file, a .md twin, /mcp, Accept preferring markdown) has
    // nothing at the origin, and a user's assistant may be opted in, so a cold start waits up to discoveryTimeoutMs
    // for the manifest; any other page waits manifestWaitMs.
    if (freshness === ManifestFreshness.Expired) {
      await this.waitForRefresh(
        context,
        isAgentOnly
          ? this.deps.config.discoveryTimeoutMs
          : this.deps.config.manifestWaitMs,
      );
    }

    return this.usable();
  }

  async replace(
    { generationId }: EdgeManifest,
    context: EdgeContext,
  ): Promise<EdgeManifest | undefined> {
    const { clock, manifestRetryMs, discoveryTimeoutMs } = this.deps.config;
    const isRunning = this.refreshing.isRunning();
    const isDue = isRunning || clock.now() >= this.replaceAt;

    // Order: a manifest another request already replaced needs no download, and one being downloaded is shared.
    if (this.manifest?.generationId === generationId && isDue) {
      // Constraint: retryAt is 0 after a success, so replaceAt bounds a gateway that keeps answering another generation.
      if (!isRunning) {
        this.replaceAt = clock.now() + manifestRetryMs;
      }

      // Constraint: only a request about to get markdown comes here, so no person waits for this.
      await this.waitForRefresh(context, discoveryTimeoutMs);
    }

    const manifest = this.usable();

    return manifest?.generationId === generationId ? undefined : manifest;
  }

  forget(): void {
    this.manifest = undefined;
    this.etag = undefined;
    this.retryAt = 0;
    this.deps.gateway.restore();
  }

  private waitForRefresh(
    context: EdgeContext,
    waitMs: number,
  ): Promise<unknown> {
    const refreshing = this.refresh();

    context.waitUntil?.(refreshing);

    return waitAtMost(refreshing, waitMs);
  }

  private freshness(): ManifestFreshness {
    if (this.manifest === undefined) {
      return ManifestFreshness.Expired;
    }

    const { ttlSeconds, staleWindowSeconds } = this.manifest;
    const ageSeconds = (this.deps.config.clock.now() - this.fetchedAt) / 1000;

    if (ageSeconds < ttlSeconds) {
      return ManifestFreshness.Fresh;
    }

    return ageSeconds < ttlSeconds + staleWindowSeconds
      ? ManifestFreshness.Stale
      : ManifestFreshness.Expired;
  }

  private refreshInBackground(context: EdgeContext): void {
    const refreshing = this.refresh();

    context.waitUntil?.(refreshing);
  }

  private refresh(): Promise<void> {
    const isRetryDue = this.deps.config.clock.now() >= this.retryAt;

    if (this.refreshing.isRunning() || isRetryDue) {
      return this.refreshing.run(() => this.download());
    }

    return Promise.resolve();
  }

  private async download(): Promise<void> {
    const { config, gateway } = this.deps;

    const reply = await gateway.call({
      route: GATEWAY_PATH.manifest,
      timeoutMs: config.gatewayTimeoutMs,
      etag: this.etag,
      access: GatewayAccess.Revocable,
    });

    this.retryAt = config.clock.now() + config.manifestRetryMs;

    // Order: an unreachable gateway keeps the stale manifest; an invalid one drops it.
    if (!reply?.ok) {
      return;
    }

    this.keep(reply);
    this.fetchedAt = config.clock.now();

    if (this.manifest !== undefined) {
      this.retryAt = 0;
      gateway.restore();
    }
  }

  private keep({ status, headers, text }: GatewayReply): void {
    // Constraint: ADR-384 — a 304 keeps the manifest; only its age resets.
    if (status === 304) {
      return;
    }

    const manifest = parseManifest(text);

    this.manifest = manifest;
    this.etag = manifest && (headers.get(HEADER.etag) ?? undefined);

    if (manifest !== undefined) {
      this.deps.stepAside.update(manifest.stepAside);
    }
  }

  private usable(): EdgeManifest | undefined {
    const isUsable =
      !this.deps.gateway.isRevoked() &&
      this.freshness() !== ManifestFreshness.Expired;

    return isUsable ? this.manifest : undefined;
  }
}
