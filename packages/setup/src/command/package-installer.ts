/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { type LockfileProject } from '../lockfile/lockfile-project.js';
import { installCommandOf } from './messages.js';

const INHERITED = 'inherit';

export interface InstallerPort {
  install(project: LockfileProject): boolean;
}

export class PackageInstaller implements InstallerPort {
  constructor(private readonly root: string) {}

  install({ manager, root }: LockfileProject): boolean {
    // Constraint: on Windows the managers are .cmd files, which only a shell starts; the text comes from a closed list, never from the repository.
    const { status } = spawnSync(installCommandOf(manager), {
      cwd: join(this.root, root),
      shell: true,
      stdio: INHERITED,
    });

    return status === 0;
  }
}
