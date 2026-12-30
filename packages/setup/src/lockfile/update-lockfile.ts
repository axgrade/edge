import { LockfileKind } from '../enums/lockfile-kind.enum.js';
import { LockfileGenerator } from './lockfile-generator.js';
import { lockfileRequestOf } from './lockfile-request.js';
import { type LockfileInput, type LockfileOutcome } from './lockfile-update.js';
import { ProcessRunner } from './process-runner.js';

export async function updateLockfile(
  input: LockfileInput,
): Promise<LockfileOutcome> {
  if (input.plan.dependencies.length === 0) {
    return { kind: LockfileKind.Unchanged };
  }

  const request = lockfileRequestOf(input);

  return typeof request === 'string'
    ? { kind: LockfileKind.Refused, reason: request }
    : new LockfileGenerator({ runner: new ProcessRunner() }).generate(request);
}
