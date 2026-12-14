import { GATEWAY_PATH, VISIT_EVENT } from './contract.js';
import { type AgentClass } from './enums/agent-class.enum.js';
import { type AgentLevel } from './enums/agent-level.enum.js';
import { type RepresentationFormat } from './enums/representation-format.enum.js';
import { type VisitOutcome } from './enums/visit-outcome.enum.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { SingleFlight } from './single-flight.js';
import { compositeKey } from './web/cache-key.js';
import { isAgentVisit, type Negotiation } from './web/negotiate.js';

export interface VisitTelemetryDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export interface AgentVisitCount {
  type: typeof VISIT_EVENT;
  minute: string;
  pathHash: string;
  agentClass: AgentClass;
  level: AgentLevel;
  format: RepresentationFormat;
  outcome: VisitOutcome;
  count: number;
}

const ISO_MINUTE_LENGTH = 16;

export class VisitTelemetry {
  private readonly counts = new Map<string, AgentVisitCount>();
  private lastFlushAt: number;
  private readonly flushing = new SingleFlight();

  constructor(private readonly deps: VisitTelemetryDeps) {
    this.lastFlushAt = deps.config.clock.now();
  }

  record(negotiation: Negotiation, outcome: VisitOutcome): void {
    if (!isAgentVisit(negotiation)) {
      return;
    }

    const visit = this.visitOf(negotiation, outcome);

    const key = compositeKey([
      visit.minute,
      visit.pathHash,
      visit.agentClass,
      visit.level,
      visit.format,
      visit.outcome,
    ]);

    const counted = this.counts.get(key);

    if (counted !== undefined) {
      counted.count += 1;

      return;
    }

    if (this.counts.size < this.deps.config.maxVisitAggregates) {
      this.counts.set(key, visit);
    }
  }

  flushAfter(context: EdgeContext): void {
    if (this.isFlushDue()) {
      const flushing = this.send();

      context.waitUntil?.(flushing);
    }
  }

  private visitOf(
    negotiation: Negotiation,
    outcome: VisitOutcome,
  ): AgentVisitCount {
    const { pathHash, format, classification } = negotiation;

    const minute = new Date(this.deps.config.clock.now())
      .toISOString()
      .slice(0, ISO_MINUTE_LENGTH);

    return {
      type: VISIT_EVENT,
      minute,
      pathHash,
      ...classification,
      format,
      outcome,
      count: 1,
    };
  }

  private isFlushDue(): boolean {
    const { clock, flushIntervalMs, flushThreshold } = this.deps.config;
    const isIntervalOver = clock.now() - this.lastFlushAt >= flushIntervalMs;
    const isFull = this.counts.size >= flushThreshold;

    return (
      !this.flushing.isRunning() &&
      this.counts.size > 0 &&
      (isIntervalOver || isFull)
    );
  }

  private send(): Promise<void> {
    const { config, gateway } = this.deps;
    const events = [...this.counts.values()];

    this.counts.clear();
    this.lastFlushAt = config.clock.now();

    // Constraint: AXG-590 — a failed send is dropped, never retried or queued.
    return this.flushing.run(() =>
      gateway.call({
        route: GATEWAY_PATH.telemetry,
        timeoutMs: config.gatewayTimeoutMs,
        body: JSON.stringify({ events }),
      }),
    );
  }
}
