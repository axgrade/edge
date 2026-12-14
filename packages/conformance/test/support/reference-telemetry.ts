import { randomUUID } from 'node:crypto';
import { TELEMETRY_LIMITS } from '../../src/contract.js';
import { sha256Hex, TELEMETRY_FLUSH_VISITS } from '../../src/defaults.js';

export interface ReferenceTelemetryDeps {
  adapterVersion: string;
  send: (body: string) => Promise<unknown>;
}

export interface ReferencePayload {
  class: string;
  confidence: string;
  pathTemplate: string;
  representation: string;
  status: number;
  bytes: number;
  count: number;
  windowSeconds: number;
}

// Constraint: test-only; the buffer cap and the minute window match the core.
const MAX_AGGREGATES = 1000;
const WINDOW_SECONDS = 60;

export class ReferenceTelemetry {
  private readonly visits = new Map<string, ReferencePayload>();
  private sending: Promise<unknown> | undefined;

  constructor(private readonly deps: ReferenceTelemetryDeps) {}

  record(pathTemplate: string, representation: string): void {
    const counted = this.visits.get(pathTemplate);

    if (counted !== undefined) {
      counted.count += 1;
    } else if (this.visits.size < MAX_AGGREGATES) {
      this.visits.set(pathTemplate, {
        class: 'other',
        confidence: 'declared',
        pathTemplate,
        representation,
        status: 200,
        bytes: 0,
        count: 1,
        windowSeconds: WINDOW_SECONDS,
      });
    }

    if (
      this.sending === undefined &&
      this.visits.size >= TELEMETRY_FLUSH_VISITS
    ) {
      this.sending = this.flush().finally(() => {
        this.sending = undefined;
      });
    }
  }

  private flush(): Promise<unknown> {
    const batchId = randomUUID();
    const occurredAt = `${new Date().toISOString().slice(0, 16)}:00.000Z`;

    const events = [...this.visits.values()].map((payload) => ({
      eventId: sha256Hex(`${batchId}|${payload.pathTemplate}`),
      occurredAt,
      payload,
    }));

    this.visits.clear();

    const { maxBatchEvents } = TELEMETRY_LIMITS;

    return Promise.all(
      Array.from(
        { length: Math.ceil(events.length / maxBatchEvents) },
        (_, index) =>
          this.deps.send(
            JSON.stringify({
              adapterVersion: this.deps.adapterVersion,
              events: events.slice(
                index * maxBatchEvents,
                (index + 1) * maxBatchEvents,
              ),
            }),
          ),
      ),
    );
  }
}
