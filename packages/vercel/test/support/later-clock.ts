import { type Clock } from '@axgrade/edge-core';

const HOUR_MS = 3_600_000;

export class LaterClock implements Clock {
  private calls = 0;

  now(): number {
    this.calls += 1;

    // Order: the first reading starts the telemetry interval; every later one is past it.
    return this.calls === 1 ? 0 : HOUR_MS;
  }
}
