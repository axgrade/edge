import { type EdgeConfig } from './options.js';
import { type InstallationIdentity, type IssuedToken } from './ports.js';
import { SingleFlight } from './single-flight.js';

export interface InstallationTokenDeps {
  config: EdgeConfig;
  identity: InstallationIdentity;
}

export class InstallationToken {
  readonly installation: string;
  private issued: IssuedToken | undefined;
  private retryAt = 0;
  private readonly issuing = new SingleFlight();

  constructor(private readonly deps: InstallationTokenDeps) {
    this.installation = deps.identity.installation;
  }

  async read(): Promise<string | undefined> {
    const { clock, tokenMarginMs } = this.deps.config;

    const isDue = !this.isValidAt(clock.now() + tokenMarginMs);

    if (isDue) {
      await this.renew();
    }

    // Order: a failed renewal keeps the current token for as long as it lasts.
    return this.isValidAt(clock.now()) ? this.issued?.token : undefined;
  }

  private isValidAt(time: number): boolean {
    return this.issued !== undefined && time < this.issued.expiresAt;
  }

  private async renew(): Promise<void> {
    if (
      this.issuing.isRunning() ||
      this.deps.config.clock.now() >= this.retryAt
    ) {
      await this.issuing.run(() => this.issue());
    }
  }

  private async issue(): Promise<void> {
    const { config, identity } = this.deps;

    // Order: set before the exchange, so one that throws also waits.
    this.retryAt = config.clock.now() + config.tokenRetryMs;

    this.issued = (await identity.issueToken()) ?? this.issued;
  }
}
