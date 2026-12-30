import { FileChangeKind } from '../enums/file-change-kind.enum.js';
import { LockfileKind } from '../enums/lockfile-kind.enum.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import {
  isAddition,
  type LockfileRequest,
  lockfileRequestOf,
} from './lockfile-request.js';
import {
  type LockfileCheckInput,
  type LockfileInput,
  type LockfileOutcome,
  type LockfileRefusal,
  type LockfileUnchanged,
} from './lockfile-update.js';

export function checkLockfile({
  files,
  plan,
  lockfile,
}: LockfileCheckInput): LockfileOutcome {
  const request = requestOrOutcomeOf({ files, plan });

  return 'kind' in request ? request : comparedOutcome(request, lockfile);
}

export function requestOrOutcomeOf(
  input: LockfileInput,
): LockfileRequest | LockfileUnchanged | LockfileRefusal {
  if (input.plan.dependencies.length === 0) {
    return { kind: LockfileKind.Unchanged };
  }

  const request = lockfileRequestOf(input);

  return typeof request === 'string'
    ? { kind: LockfileKind.Refused, reason: request }
    : request;
}

export function comparedOutcome(
  request: LockfileRequest,
  content: string,
): LockfileOutcome {
  const { leading, project } = request;

  const isAccepted =
    content.startsWith(leading) &&
    isAddition(request, content.slice(leading.length));

  return isAccepted
    ? {
        kind: LockfileKind.Updated,
        file: { path: project.path, content, change: FileChangeKind.Updated },
      }
    : {
        kind: LockfileKind.Refused,
        reason: LockfileRefusalReason.OtherDependencyChanged,
      };
}
