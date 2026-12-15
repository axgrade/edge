import { GATEWAY_PATH, MAX_BATCH_EVENTS } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type StepAside } from './step-aside.js';
import { isRetryable, parseReceipt, retryAtOf } from './web/gateway-input.js';
import { type VisitEvent } from './web/visit-event.js';

export interface VisitBatchSenderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  stepAside: StepAside;
}

export interface VisitBatch {
  events: VisitEvent[];
  retried: ReadonlySet<string>;
}

export class VisitBatchSender {
  private retry: VisitEvent[] = [];
  private retryAt = 0;

  constructor(private readonly deps: VisitBatchSenderDeps) {}

  isWaiting(): boolean {
    return this.deps.config.clock.now() < this.retryAt;
  }

  hasRetry(): boolean {
    return this.retry.length > 0;
  }

  async send(fresh: VisitEvent[]): Promise<void> {
    const { maxVisitAggregates } = this.deps.config;
    const overflow = this.retry.length + fresh.length - maxVisitAggregates;

    // Constraint: the buffer cap holds retried events too; the oldest retried go first.
    const retried = this.retry.slice(Math.max(0, overflow));
    const events = [...retried, ...fresh];
    const retriedIds = new Set(retried.map(({ eventId }) => eventId));

    this.retry = [];

    const batches = Array.from(
      { length: Math.ceil(events.length / MAX_BATCH_EVENTS) },
      (_, index) =>
        events.slice(index * MAX_BATCH_EVENTS, (index + 1) * MAX_BATCH_EVENTS),
    );

    // Order: batches go one after another, so a 429 keeps the rest of the flush for the retry unsent.
    await batches.reduce(
      async (throttled, batch) =>
        (await throttled)
          ? this.keep(batch)
          : this.post({ events: batch, retried: retriedIds }),
      Promise.resolve(false),
    );
  }

  private keep(events: VisitEvent[]): boolean {
    this.retry.push(...events);

    return true;
  }

  private async post({ events, retried }: VisitBatch): Promise<boolean> {
    const { config, gateway, stepAside } = this.deps;

    const reply = await gateway.call({
      route: GATEWAY_PATH.agentVisits,
      timeoutMs: config.gatewayTimeoutMs,
      body: JSON.stringify({ adapterVersion: config.edgeHeader, events }),
      access: GatewayAccess.Credential,
    });

    const receipt = reply?.ok && parseReceipt(reply.text);

    // Constraint: ADR-380 — the receipt says whether the quota is used up.
    if (receipt) {
      stepAside.update(receipt);

      return false;
    }

    if (isRetryable(reply?.status)) {
      // Constraint: ADR-380 bills at ingest, so a failed batch is resent once with the same eventIds, then dropped.
      this.retry.push(...events.filter(({ eventId }) => !retried.has(eventId)));
      this.retryAt = reply ? retryAtOf(reply.headers, config.clock.now()) : 0;
    }

    return reply?.status === 429;
  }
}
