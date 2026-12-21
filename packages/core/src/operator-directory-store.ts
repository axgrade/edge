import { GATEWAY_PATH, OPERATOR_DIRECTORY } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import type { GatewayClient } from './gateway-client.js';
import type { EdgeConfig } from './options.js';
import type { EdgeContext, RepresentationCache } from './ports.js';
import { SingleFlight } from './single-flight.js';
import { compositeKey } from './web/cache-key.js';
import {
  type OperatorDirectory,
  parseOperatorDirectory,
} from './web/operator-directory.js';
import { waitAtMost } from './web/wait.js';

export interface OperatorDirectoryStoreDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  cache: RepresentationCache;
}

interface StoredDirectory {
  version: string;
  directory: OperatorDirectory | undefined;
  expiresAt: number;
}

export class OperatorDirectoryStore {
  private stored: StoredDirectory | undefined;
  private readonly loading = new SingleFlight();

  constructor(private readonly deps: OperatorDirectoryStoreDeps) {}

  peek(version: string, context: EdgeContext): OperatorDirectory | undefined {
    // Constraint: never waits; a due directory loads in the background.
    if (this.isDue(version)) {
      const loading = this.loadOnce(version);

      context.waitUntil?.(loading);
    }

    return this.stored?.version === version ? this.stored.directory : undefined;
  }

  async read(
    version: string,
    context: EdgeContext,
  ): Promise<OperatorDirectory | undefined> {
    // Constraint: a cold directory delays a request by manifestWaitMs at most; meanwhile it stays declared.
    if (this.isDue(version)) {
      await waitAtMost(this.loadOnce(version), this.deps.config.manifestWaitMs);
    }

    return this.peek(version, context);
  }

  private isDue(version: string): boolean {
    const isExpired =
      (this.stored?.expiresAt ?? 0) <= this.deps.config.clock.now();

    // Constraint: only a published version is fetched; `none` or anything else keeps the declared classification.
    return (
      OPERATOR_DIRECTORY.version.test(version) &&
      (this.stored?.version !== version || isExpired)
    );
  }

  private loadOnce(version: string): Promise<void> {
    return this.loading.run(() => this.load(version));
  }

  private async load(version: string): Promise<void> {
    const { config, cache } = this.deps;
    const key = compositeKey([OPERATOR_DIRECTORY.cacheKey, version]);
    // Constraint: a failing cache is a miss or a skipped write, never a failed request.
    const cached = await cache.get(key).catch(() => undefined);
    const text = cached ?? (await this.download(version));

    const directory =
      text === undefined ? undefined : parseOperatorDirectory(text, version);

    if (text !== undefined && directory !== undefined && cached === undefined) {
      await cache.put(key, text).catch(() => undefined);
    }

    // Order: a missing or bad directory is asked again after manifestRetryMs, so a down gateway adds no latency.
    const lifetimeMs =
      directory === undefined ? config.manifestRetryMs : config.directoryTtlMs;

    this.stored = {
      version,
      directory,
      expiresAt: config.clock.now() + lifetimeMs,
    };
  }

  private async download(version: string): Promise<string | undefined> {
    const { config, gateway } = this.deps;

    // Constraint: the directory never revokes the key; only the manifest and representations do.
    const reply = await gateway.call({
      route: GATEWAY_PATH.operatorDirectory + version,
      timeoutMs: config.gatewayTimeoutMs,
      access: GatewayAccess.Credential,
    });

    return reply?.status === 200 ? reply.text : undefined;
  }
}
