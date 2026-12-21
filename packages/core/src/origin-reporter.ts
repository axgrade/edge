import { GatewayAccess } from './enums/gateway-access.enum.js';
import { OriginReportMethod } from './enums/origin-report.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { isRetryable, retryAtOf } from './web/gateway-input.js';

export interface OriginReporterDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  route: string;
}

export class OriginReporter {
  private reported: string | undefined;
  private latest = '';
  private reportedAt = 0;
  private retryAt = 0;
  private sending: Promise<void> | undefined;

  constructor(private readonly deps: OriginReporterDeps) {}

  report(body: string, context: EdgeContext): void {
    this.latest = body;

    // Constraint: the body is the whole report; an equal body is unchanged.
    if (this.isSettled(body)) {
      return;
    }

    // Constraint: fire-and-forget after the response; a visitor never waits for the report.
    this.sending = this.drain().finally(() => {
      this.sending = undefined;
    });

    context.waitUntil?.(this.sending);
  }

  private async drain(): Promise<void> {
    const body = this.latest;

    await this.send(body);

    // Constraint: a report observed while another was in flight is sent next, never dropped.
    if (body !== this.latest && this.deps.config.clock.now() >= this.retryAt) {
      await this.drain();
    }
  }

  private isSettled(body: string): boolean {
    const now = this.deps.config.clock.now();

    // Constraint: one report at a time, none before the retry time, and an unchanged state only once per interval.
    return (
      this.sending !== undefined ||
      now < this.retryAt ||
      (body === this.reported &&
        now - this.reportedAt < this.deps.config.reportIntervalMs)
    );
  }

  private async send(body: string): Promise<void> {
    const { config, gateway, route } = this.deps;
    const now = config.clock.now();

    // Constraint: a 401 is the manifest's revocation signal; nothing from the visitor is sent.
    const reply = await gateway.call({
      route,
      method: OriginReportMethod.Put,
      timeoutMs: config.gatewayTimeoutMs,
      body,
      access: GatewayAccess.Revocable,
    });

    if (isRetryable(reply?.status)) {
      const retryAt = reply ? retryAtOf(reply.headers, now) : now;

      this.retryAt = Math.max(retryAt, now + config.reportRetryMs);

      return;
    }

    // Constraint: a refused report (400, 401, 403) is not retried before the next interval or state change.
    this.reported = body;
    this.reportedAt = now;
  }
}
