import { randomUUID } from 'node:crypto';
import { TELEMETRY_LIMITS } from '../../src/contract.js';
import { sha256Hex, TELEMETRY_FLUSH_VISITS } from '../../src/defaults.js';
import { type ReferenceAgent } from './reference-agents.js';

export interface ReferenceTelemetryDeps {
  adapterVersion: string;
  // Returns whether the gateway accepted the batch.
  send: (body: string) => Promise<boolean>;
}

export interface ReferencePayload extends ReferenceAgent {
  confidence: string;
  pathTemplate: string;
  representation: string;
  status: number;
  bytes: number;
  count: number;
  windowSeconds: number;
}

export interface ReferenceVisit {
  representation: string;
  agent: ReferenceAgent;
}

// Constraint: test-only; the buffer cap and the minute window match the core.
const MAX_AGGREGATES = 1000;
const WINDOW_SECONDS = 60;

interface ReferenceEvent {
  eventId: string;
  occurredAt: string;
  payload: ReferencePayload;
}

export class ReferenceTelemetry {
  private readonly visits = new Map<string, ReferencePayload>();
  // Constraint: as in the core, a failed event is retried once with the next flush, oldest first.
  private retries: ReferenceEvent[] = [];
  private sending: Promise<unknown> | undefined;

  constructor(private readonly deps: ReferenceTelemetryDeps) {}

  record(
    pathTemplate: string,
    { representation, agent }: ReferenceVisit,
  ): void {
    const counted = this.visits.get(pathTemplate);

    if (counted !== undefined) {
      counted.count += 1;
    } else if (this.visits.size < MAX_AGGREGATES) {
      this.visits.set(pathTemplate, {
        ...agent,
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

    const retried = new Set(this.retries);

    const events = [
      ...this.retries,
      ...[...this.visits.values()].map((payload) => ({
        eventId: sha256Hex(`${batchId}|${payload.pathTemplate}`),
        occurredAt,
        payload,
      })),
    ];

    this.retries = [];
    this.visits.clear();

    const { maxBatchEvents } = TELEMETRY_LIMITS;

    return Promise.all(
      Array.from(
        { length: Math.ceil(events.length / maxBatchEvents) },
        async (_, index) => {
          const batch = events.slice(
            index * maxBatchEvents,
            (index + 1) * maxBatchEvents,
          );

          const isAccepted = await this.deps.send(
            JSON.stringify({
              adapterVersion: this.deps.adapterVersion,
              events: batch,
            }),
          );

          if (!isAccepted) {
            this.retries.push(...batch.filter((event) => !retried.has(event)));
          }
        },
      ),
    );
  }
}
