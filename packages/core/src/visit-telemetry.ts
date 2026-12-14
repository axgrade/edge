import { GATEWAY_PATH, VISIT_EVENT } from './contract.js';
import { type GatewayClient } from './gateway-client.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import {
  type AgentClass,
  type ClassificationLevel,
} from './web/classify-agent.js';

export interface VisitTelemetryDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export interface AgentVisit {
  pathHash: string;
  agentClass: AgentClass;
  level: ClassificationLevel;
  format: 'markdown' | 'html';
  outcome: 'served' | 'cached' | 'fallback';
}

export interface AgentVisitCount extends AgentVisit {
  type: typeof VISIT_EVENT;
  minute: string;
  count: number;
}

const ISO_MINUTE_LENGTH = 16;

export class VisitTelemetry {
  private readonly counts = new Map<string, AgentVisitCount>();
  private lastFlushAt: number;
  private flushing: Promise<void> | undefined;

  constructor(private readonly deps: VisitTelemetryDeps) {
    this.lastFlushAt = deps.config.clock.now();
  }

  record(visit: AgentVisit): void {
    const minute = new Date(this.deps.config.clock.now())
      .toISOString()
      .slice(0, ISO_MINUTE_LENGTH);
    const { pathHash, agentClass, level, format, outcome } = visit;
    const key = [minute, pathHash, agentClass, level, format, outcome].join(
      '|',
    );
    const counted = this.counts.get(key);

    if (counted !== undefined) {
      counted.count += 1;

      return;
    }

    if (this.counts.size < this.deps.config.maxVisitAggregates) {
      this.counts.set(key, { type: VISIT_EVENT, minute, ...visit, count: 1 });
    }
  }

  flushAfter(context: EdgeContext): void {
    if (this.isFlushDue()) {
      const flushing = this.send();

      context.waitUntil?.(flushing);
    }
  }

  private isFlushDue(): boolean {
    const { clock, flushIntervalMs, flushThreshold } = this.deps.config;
    const isIntervalOver = clock.now() - this.lastFlushAt >= flushIntervalMs;
    const isFull = this.counts.size >= flushThreshold;

    return (
      this.flushing === undefined &&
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
    this.flushing = gateway
      .call({
        path: GATEWAY_PATH.telemetry,
        timeoutMs: config.gatewayTimeoutMs,
        body: JSON.stringify({ events }),
      })
      .then(() => {
        this.flushing = undefined;
      });

    return this.flushing;
  }
}
