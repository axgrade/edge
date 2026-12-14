import { sha256Hex, TELEMETRY_FLUSH_VISITS } from '../../src/defaults.js';

export interface ReferenceTelemetryDeps {
  send: (body: string) => Promise<unknown>;
}

export interface ReferenceVisit {
  pathHash: string;
  count: number;
}

export class ReferenceTelemetry {
  private readonly visits = new Map<string, ReferenceVisit>();

  constructor(private readonly deps: ReferenceTelemetryDeps) {}

  async record(path: string): Promise<void> {
    const pathHash = sha256Hex(path);
    const counted = this.visits.get(pathHash) ?? { pathHash, count: 0 };

    this.visits.set(pathHash, { pathHash, count: counted.count + 1 });

    if (this.visits.size < TELEMETRY_FLUSH_VISITS) {
      return;
    }

    const events = [...this.visits.values()];

    this.visits.clear();
    await this.deps.send(JSON.stringify({ events }));
  }
}
