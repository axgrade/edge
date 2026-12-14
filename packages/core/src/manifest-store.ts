import { isSupportedContractVersion } from './contract-version.js';
import { type EdgeManifest, GATEWAY_PATH } from './contract.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';

export interface ManifestStoreDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

type Freshness = 'fresh' | 'stale' | 'expired';

const TEXT_FIELDS = [
  'contractVersion',
  'installationId',
  'generationId',
  'operatorDirectoryVersion',
] as const;
const LIST_FIELDS = [
  'approvedPrefixes',
  'pathHashes',
  'classifiedAgentOptIn',
] as const;
const SECONDS_FIELDS = ['ttlSeconds', 'staleWindowSeconds'] as const;

export class ManifestStore {
  private manifest: EdgeManifest | undefined;
  private fetchedAt = 0;
  private retryAt = 0;
  private refreshing: Promise<void> | undefined;

  constructor(private readonly deps: ManifestStoreDeps) {}

  async read(context: EdgeContext): Promise<EdgeManifest | undefined> {
    if (this.deps.gateway.isRevoked()) {
      this.refreshInBackground(context);

      return undefined;
    }

    const freshness = this.freshness();

    if (freshness === 'stale') {
      this.refreshInBackground(context);
    }

    if (freshness === 'expired') {
      await this.refresh();
    }

    return this.usable();
  }

  private freshness(): Freshness {
    if (this.manifest === undefined) {
      return 'expired';
    }

    const { ttlSeconds, staleWindowSeconds } = this.manifest;
    const ageSeconds = (this.deps.config.clock.now() - this.fetchedAt) / 1000;

    if (ageSeconds < ttlSeconds) {
      return 'fresh';
    }

    return ageSeconds < ttlSeconds + staleWindowSeconds ? 'stale' : 'expired';
  }

  private refreshInBackground(context: EdgeContext): void {
    const refreshing = this.refresh();

    context.waitUntil?.(refreshing);
  }

  private refresh(): Promise<void> {
    const isRetryDue = this.deps.config.clock.now() >= this.retryAt;

    // Order: one refresh in flight; concurrent requests share it.
    if (this.refreshing === undefined && isRetryDue) {
      this.refreshing = this.download().finally(() => {
        this.refreshing = undefined;
      });
    }

    return this.refreshing ?? Promise.resolve();
  }

  private async download(): Promise<void> {
    const { config, gateway } = this.deps;
    const reply = await gateway.call({
      path: GATEWAY_PATH.manifest,
      timeoutMs: config.gatewayTimeoutMs,
    });

    this.retryAt = config.clock.now() + config.manifestRetryMs;

    // Order: an unreachable gateway keeps the stale manifest; an invalid one drops it.
    if (reply === undefined) {
      return;
    }

    this.manifest = this.parse(reply.text);
    this.fetchedAt = config.clock.now();

    if (this.manifest !== undefined) {
      this.retryAt = 0;
      gateway.restore();
    }
  }

  private parse(text: string): EdgeManifest | undefined {
    try {
      const candidate: unknown = JSON.parse(text);

      return this.isManifest(candidate) ? candidate : undefined;
    } catch {
      return undefined;
    }
  }

  private isManifest(candidate: unknown): candidate is EdgeManifest {
    if (typeof candidate !== 'object' || candidate === null) {
      return false;
    }

    const fields = candidate as Record<string, unknown>;
    const isList = (field: unknown) =>
      Array.isArray(field) && field.every((entry) => typeof entry === 'string');

    return (
      TEXT_FIELDS.every((name) => typeof fields[name] === 'string') &&
      LIST_FIELDS.every((name) => isList(fields[name])) &&
      SECONDS_FIELDS.map((name) => fields[name]).every(
        (seconds) => typeof seconds === 'number' && seconds >= 0,
      ) &&
      isSupportedContractVersion(String(fields['contractVersion']))
    );
  }

  private usable(): EdgeManifest | undefined {
    const isUsable =
      !this.deps.gateway.isRevoked() && this.freshness() !== 'expired';

    return isUsable ? this.manifest : undefined;
  }
}
