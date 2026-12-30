import { type LockfileKind } from '../enums/lockfile-kind.enum.js';
import { type LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import {
  type FileChange,
  type SetupPlan,
  type SourceFile,
} from '../setup-plan.js';

export interface LockfileInput {
  files: readonly SourceFile[];
  plan: SetupPlan;
}

export interface LockfileUpdateInput extends LockfileInput {
  proxy?: string | undefined;
}

export interface LockfileCheckInput extends LockfileInput {
  lockfile: string;
}

export interface LockfileUpdated {
  kind: LockfileKind.Updated;
  file: FileChange;
}

export interface LockfileUnchanged {
  kind: LockfileKind.Unchanged;
}

export interface LockfileRefusal {
  kind: LockfileKind.Refused;
  reason: LockfileRefusalReason;
}

export type LockfileOutcome =
  LockfileUpdated | LockfileUnchanged | LockfileRefusal;
