/// <reference types="node" />
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCKFILE_TIMEOUT_MS, type ManagerRelease } from '../defaults.js';
import { FileChangeKind } from '../enums/file-change-kind.enum.js';
import { LockfileKind } from '../enums/lockfile-kind.enum.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { isAddition, type LockfileRequest } from './lockfile-request.js';
import { type LockfileOutcome } from './lockfile-update.js';
import { ManagerRun } from './manager-run.js';
import { type ProcessPort } from './process-runner.js';

export interface LockfileGeneratorDeps {
  runner: ProcessPort;
}

interface Attempts {
  releases: readonly ManagerRelease[];
  directory: string;
  signal: AbortSignal;
}

const TEMPORARY_PREFIX = 'axgrade-lockfile-';

export class LockfileGenerator {
  constructor(private readonly deps: LockfileGeneratorDeps) {}

  async generate(request: LockfileRequest): Promise<LockfileOutcome> {
    const directory = await mkdtemp(join(tmpdir(), TEMPORARY_PREFIX));
    const signal = AbortSignal.timeout(LOCKFILE_TIMEOUT_MS);
    const { releases } = request;

    try {
      return await this.firstAddition(request, { releases, directory, signal });
    } catch (error) {
      if (signal.aborted) {
        return {
          kind: LockfileKind.Refused,
          reason: LockfileRefusalReason.TimedOut,
        };
      }

      throw error;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private async firstAddition(
    request: LockfileRequest,
    { releases, directory, signal }: Attempts,
  ): Promise<LockfileOutcome> {
    const [release, ...others] = releases;

    if (release === undefined) {
      return {
        kind: LockfileKind.Refused,
        reason: LockfileRefusalReason.OtherDependencyChanged,
      };
    }

    const { runner } = this.deps;

    const run = new ManagerRun({
      runner,
      release,
      signal,
      directory: join(directory, release.version),
    });

    const relocked = await run.relock(request);

    if ('reason' in relocked) {
      return { kind: LockfileKind.Refused, reason: relocked.reason };
    }

    return isAddition(request, relocked.lockfile)
      ? {
          kind: LockfileKind.Updated,
          file: {
            path: request.project.path,
            content: `${request.leading}${relocked.lockfile}`,
            change: FileChangeKind.Updated,
          },
        }
      : this.firstAddition(request, { releases: others, directory, signal });
  }
}
