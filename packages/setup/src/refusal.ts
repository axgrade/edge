import { GENERAL_STEPS, KEYLESS_STEPS, MANUAL_STEPS } from './defaults.js';
import { PlanKind } from './enums/plan-kind.enum.js';
import { type RefusalReason } from './enums/refusal-reason.enum.js';
import { type SetupRuntime } from './enums/setup-runtime.enum.js';
import { type SetupRefusal } from './setup-plan.js';

interface RefusalContext {
  runtime?: SetupRuntime;
  candidates?: readonly string[];
}

export function refuse(
  reason: RefusalReason,
  { runtime, candidates = [] }: RefusalContext = {},
): SetupRefusal {
  return {
    kind: PlanKind.Refused,
    reason,
    manualSteps: runtime === undefined ? GENERAL_STEPS : MANUAL_STEPS[runtime],
    candidates,
  };
}

export function withoutKeySteps(refusal: SetupRefusal): SetupRefusal {
  return {
    ...refusal,
    manualSteps: refusal.manualSteps.map(
      (step) => KEYLESS_STEPS.get(step) ?? step,
    ),
  };
}
