import { requestOrOutcomeOf } from './check-lockfile.js';
import { LockfileGenerator } from './lockfile-generator.js';
import { type LockfileInput, type LockfileOutcome } from './lockfile-update.js';
import { ProcessRunner } from './process-runner.js';

export async function updateLockfile(
  input: LockfileInput,
): Promise<LockfileOutcome> {
  const request = requestOrOutcomeOf(input);

  return 'kind' in request
    ? request
    : new LockfileGenerator({ runner: new ProcessRunner() }).generate(request);
}
