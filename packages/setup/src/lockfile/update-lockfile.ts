import { requestOrOutcomeOf } from './check-lockfile.js';
import { LockfileGenerator } from './lockfile-generator.js';
import {
  type LockfileOutcome,
  type LockfileUpdateInput,
} from './lockfile-update.js';
import { ProcessRunner } from './process-runner.js';
import { proxyAddressOf } from './proxy-address.js';

export async function updateLockfile({
  files,
  plan,
  proxy,
}: LockfileUpdateInput): Promise<LockfileOutcome> {
  const proxyAddress = proxy === undefined ? undefined : proxyAddressOf(proxy);
  const request = requestOrOutcomeOf({ files, plan });

  return 'kind' in request
    ? request
    : new LockfileGenerator({
        runner: new ProcessRunner(),
        proxy: proxyAddress,
      }).generate(request);
}
