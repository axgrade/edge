import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type ProcessOutcome,
  type ProcessPort,
  type ProcessRequest,
} from '../../src/lockfile/process-runner.js';
import { type LockfileFixture } from './lockfiles.js';

export class FakeManager implements ProcessPort {
  readonly requests: ProcessRequest[] = [];
  private failure: string | undefined;

  constructor(
    private readonly lockfileName: string,
    private readonly lockfiles: readonly string[],
  ) {}

  static writing({ name }: LockfileFixture, ...texts: string[]): FakeManager {
    return new FakeManager(name, texts);
  }

  failWith(output: string): void {
    this.failure = output;
  }

  async run(request: ProcessRequest): Promise<ProcessOutcome> {
    this.requests.push(request);

    // The first of each pair of calls downloads the manager.
    if (this.requests.length % 2 === 1) {
      return { isSuccess: true, output: '' };
    }

    if (this.failure !== undefined) {
      return { isSuccess: false, output: this.failure };
    }

    await writeFile(
      join(request.directory, this.lockfileName),
      this.lockfiles[this.requests.length / 2 - 1] ?? '',
    );

    return { isSuccess: true, output: '' };
  }
}
