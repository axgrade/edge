import { type EdgeManifest, GATEWAY_PATH } from './contract.js';
import { ManifestFreshness } from './enums/manifest-freshness.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { SingleFlight } from './single-flight.js';
import { parseManifest } from './web/parse-manifest.js';

export interface ManifestStoreDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export class ManifestStore {
  private manifest: EdgeManifest | undefined;
  private fetchedAt = 0;
  private retryAt = 0;
  private readonly refreshing = new SingleFlight();

  constructor(private readonly deps: ManifestStoreDeps) {}

  async read(context: EdgeContext): Promise<EdgeManifest | undefined> {
    if (this.deps.gateway.isRevoked()) {
      this.refreshInBackground(context);

      return undefined;
    }

    const freshness = this.freshness();

    if (freshness === ManifestFreshness.Stale) {
      this.refreshInBackground(context);
    }

    if (freshness === ManifestFreshness.Expired) {
      await this.refresh();
    }

    return this.usable();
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
    });

    this.retryAt = config.clock.now() + config.manifestRetryMs;

    // Order: an unreachable gateway keeps the stale manifest; an invalid one drops it.
    if (reply === undefined) {
      return;
    }

    this.manifest = parseManifest(reply.text);
    this.fetchedAt = config.clock.now();

    if (this.manifest !== undefined) {
      this.retryAt = 0;
      gateway.restore();
    }
  }

  private usable(): EdgeManifest | undefined {
    const isUsable =
      !this.deps.gateway.isRevoked() &&
      this.freshness() !== ManifestFreshness.Expired;

    return isUsable ? this.manifest : undefined;
  }
}
