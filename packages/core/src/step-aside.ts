import { type StepAsideSignal } from './contract.js';
import { type Clock } from './ports.js';

export interface StepAsideDeps {
  clock: Clock;
}

export class StepAside {
  private signal: StepAsideSignal = { quotaExhausted: false, renewsAt: null };

  constructor(private readonly deps: StepAsideDeps) {}

  update(signal: StepAsideSignal): void {
    this.signal = signal;
  }

  isActive(): boolean {
    const { quotaExhausted, renewsAt } = this.signal;

    // Constraint: ADR-380 — a null renewsAt lasts until a later receipt or manifest lifts it.
    const renewal = renewsAt === null ? Infinity : Date.parse(renewsAt);

    return quotaExhausted && this.deps.clock.now() < renewal;
  }
}
