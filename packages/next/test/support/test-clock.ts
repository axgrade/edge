import { type Clock } from '@axgrade/edge-core';

export class TestClock implements Clock {
  private time = 0;

  now(): number {
    return this.time;
  }

  advance(milliseconds: number): void {
    this.time += milliseconds;
  }
}
