import { type FileChangeKind } from './enums/file-change-kind.enum.js';
import { type PlanKind } from './enums/plan-kind.enum.js';
import { type PlanWarning } from './enums/plan-warning.enum.js';
import { type RefusalReason } from './enums/refusal-reason.enum.js';
import { type SetupRuntime } from './enums/setup-runtime.enum.js';

export interface SourceFile {
  path: string;
  content: string;
}

export interface HostOptions {
  hosts: readonly string[];
  installation?: string | undefined;
  domainProof?: string | undefined;
}

export interface SetupInput extends HostOptions {
  files: readonly SourceFile[];
  siteRoot?: string | undefined;
}

export interface FileChange extends SourceFile {
  change: FileChangeKind;
}

export interface AddedDependency {
  name: string;
  range: string;
}

export interface RequiredVariable {
  name: string;
  isSecret: boolean;
}

export interface SetupPlan {
  kind: PlanKind.Planned;
  runtime: SetupRuntime;
  siteRoot: string;
  files: readonly FileChange[];
  dependencies: readonly AddedDependency[];
  variables: readonly RequiredVariable[];
  warnings: readonly PlanWarning[];
}

export interface SetupRefusal {
  kind: PlanKind.Refused;
  reason: RefusalReason;
  manualSteps: readonly string[];
  candidates: readonly string[];
}
