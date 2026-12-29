import { type InstallerPort } from '../../src/command/package-installer.js';
import { type LockfileProject } from '../../src/lockfile/lockfile-project.js';

export class FakeInstaller implements InstallerPort {
  readonly installed: LockfileProject[] = [];

  install(project: LockfileProject): boolean {
    this.installed.push(project);

    return true;
  }
}
