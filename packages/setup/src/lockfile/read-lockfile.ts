import { PackageManager } from '../enums/package-manager.enum.js';
import { type LockfileView } from './lockfile-view.js';
import { readNpmLockfile } from './npm-lockfile.js';
import { readPnpmLockfile } from './pnpm-lockfile.js';
import { readYarnLockfile } from './yarn-lockfile.js';

type LockfileReader = (lockfile: string) => LockfileView;

const READERS: Readonly<Record<PackageManager, LockfileReader>> = {
  [PackageManager.Npm]: readNpmLockfile,
  [PackageManager.Pnpm]: readPnpmLockfile,
  [PackageManager.YarnClassic]: readYarnLockfile,
  [PackageManager.YarnBerry]: readYarnLockfile,
};

export function readLockfile(
  manager: PackageManager,
  lockfile: string,
): LockfileView {
  return READERS[manager](lockfile);
}
