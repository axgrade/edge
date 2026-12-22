import type { EdgeConfig } from './options.js';
import type { EdgeContext } from './ports.js';
import { SingleFlight } from './single-flight.js';
import type { VisitBatchSender } from './visit-batch-sender.js';
import {
  aggregateKeyOf,
  aggregateOf,
  type VisitAggregate,
  visitEventOf,
  type VisitRecord,
} from './web/visit-event.js';
import { sleep } from './web/wait.js';

export interface VisitTelemetryDeps {
  config: EdgeConfig;
  sender: VisitBatchSender;
}

export interface ResponseVisit {
  visit: VisitRecord | undefined;
  status: number;
  context: EdgeContext;
}

const ISO_MINUTE_LENGTH = 16;

export class VisitTelemetry {
  private readonly counts = new Map<string, VisitAggregate>();
  private lastFlushAt: number;
  private readonly flushing = new SingleFlight();
  private burstFlushAt = 0;

  constructor(private readonly deps: VisitTelemetryDeps) {
    this.lastFlushAt = deps.config.clock.now();
  }

  afterResponse({ visit, status, context }: ResponseVisit): void {
    if (visit !== undefined) {
      this.record(visit, status);
    }

    // Order: the work starts here; `waitUntil?.(work())` would skip it on a host without waitUntil.
    const flushing = this.isFlushDue() ? this.send() : this.burstFlush();

    if (flushing !== undefined) {
      context.waitUntil?.(flushing);
    }
  }

  private burstFlush(): Promise<void> | undefined {
    // Constraint: a serverless instance may never see another request, so a visit with no flush scheduled after it
    // hands the runtime one shortly after; at most one per flushDelayMs and instance. A time, not a flag, so a flush
    // the runtime cut off never blocks the next one.
    const now = this.deps.config.clock.now();

    if (this.counts.size === 0 || now < this.burstFlushAt) {
      return undefined;
    }

    this.burstFlushAt = now + this.deps.config.flushDelayMs;

    return this.flushAfterBurst();
  }

  private async flushAfterBurst(): Promise<void> {
    const { clock, flushDelayMs } = this.deps.config;

    await (clock.sleep ?? sleep)(flushDelayMs);

    if (this.canSend()) {
      await this.send();
    }
  }

  private record(visit: VisitRecord, status: number): void {
    const minute = new Date(this.deps.config.clock.now())
      .toISOString()
      .slice(0, ISO_MINUTE_LENGTH);

    const aggregate = aggregateOf({ visit, status, minute });
    const key = aggregateKeyOf(aggregate);
    const counted = this.counts.get(key);

    if (counted !== undefined) {
      counted.payload.count += 1;
      counted.payload.bytes += visit.bytes;

      return;
    }

    if (this.counts.size < this.deps.config.maxVisitAggregates) {
      this.counts.set(key, aggregate);
    }
  }

  private isFlushDue(): boolean {
    const { clock, flushIntervalMs, flushThreshold } = this.deps.config;
    const isIntervalOver = clock.now() - this.lastFlushAt >= flushIntervalMs;
    const isFull = this.counts.size >= flushThreshold;

    return this.canSend() && (isIntervalOver || isFull);
  }

  private canSend(): boolean {
    // Constraint: events kept for a retry are resent even when no new visit arrived.
    const hasEvents = this.counts.size > 0 || this.deps.sender.hasRetry();

    return (
      !this.flushing.isRunning() && !this.deps.sender.isWaiting() && hasEvents
    );
  }

  private send(): Promise<void> {
    const aggregates = [...this.counts.values()];

    this.counts.clear();
    this.lastFlushAt = this.deps.config.clock.now();

    return this.flushing.run(async () => {
      const batchId = crypto.randomUUID();

      const events = await Promise.all(
        aggregates.map((aggregate) => visitEventOf(batchId, aggregate)),
      );

      await this.deps.sender.send(events);
    });
  }
}
