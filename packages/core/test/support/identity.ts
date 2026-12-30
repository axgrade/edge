import { type Clock, type InstallationIdentity } from '../../src/index.js';
import { MINUTE_MS } from './fixtures.js';

export const INSTALLATION = 'inst_public_1';
export const TOKEN_LIFETIME_MS = 60 * MINUTE_MS;

export class FakeIdentity implements InstallationIdentity {
  readonly installation = INSTALLATION;
  exchanges = 0;
  private failure: Error | undefined;
  private isAbsent = false;

  constructor(private readonly clock: Clock) {}

  failWith(failure: Error | undefined): void {
    this.failure = failure;
  }

  loseToken(): void {
    this.isAbsent = true;
  }

  async issueToken(): ReturnType<InstallationIdentity['issueToken']> {
    this.exchanges += 1;
    await Promise.resolve();

    if (this.failure !== undefined) {
      throw this.failure;
    }

    return this.isAbsent
      ? undefined
      : {
          token: `token-${String(this.exchanges)}`,
          expiresAt: this.clock.now() + TOKEN_LIFETIME_MS,
        };
  }
}
