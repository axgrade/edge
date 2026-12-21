import { GATEWAY_PATH } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { McpReportMethod } from './enums/mcp-method.enum.js';
import { type McpOriginStatus } from './enums/mcp-origin-status.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { isRetryable, retryAtOf } from './web/gateway-input.js';

export interface McpOriginReporterDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export interface McpOriginReport {
  host: string;
  status: McpOriginStatus;
}

export interface ObservedMcpOrigin extends McpOriginReport {
  context: EdgeContext;
}

export class McpOriginReporter {
  private reported: McpOriginReport | undefined;
  private reportedAt = 0;
  private retryAt = 0;
  private sending: Promise<void> | undefined;

  constructor(private readonly deps: McpOriginReporterDeps) {}

  observe({ host, status, context }: ObservedMcpOrigin): void {
    if (this.isSettled({ host, status })) {
      return;
    }

    // Constraint: fire-and-forget after the response; a visitor never waits for the report.
    this.sending = this.send({ host, status }).finally(() => {
      this.sending = undefined;
    });

    context.waitUntil?.(this.sending);
  }

  private isSettled({ host, status }: McpOriginReport): boolean {
    const now = this.deps.config.clock.now();
    const { mcpReportIntervalMs } = this.deps.config;

    const isUnchanged =
      this.reported?.host === host && this.reported.status === status;

    // Constraint: one report at a time, none before the retry time, and an unchanged state only once per interval.
    return (
      this.sending !== undefined ||
      now < this.retryAt ||
      (isUnchanged && now - this.reportedAt < mcpReportIntervalMs)
    );
  }

  private async send(report: McpOriginReport): Promise<void> {
    const { config, gateway } = this.deps;
    const now = config.clock.now();

    // Constraint: a 401 is the manifest's revocation signal; nothing from the visitor is sent.
    const reply = await gateway.call({
      route: GATEWAY_PATH.mcpOrigin,
      method: McpReportMethod.Put,
      timeoutMs: config.gatewayTimeoutMs,
      body: JSON.stringify(report),
      access: GatewayAccess.Revocable,
    });

    if (isRetryable(reply?.status)) {
      const retryAt = reply ? retryAtOf(reply.headers, now) : now;

      this.retryAt = Math.max(retryAt, now + config.mcpReportRetryMs);

      return;
    }

    // Constraint: a refused report (400, 401, 403) is not retried before the next interval or state change.
    this.reported = report;
    this.reportedAt = now;
  }
}
