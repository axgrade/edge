import { EMPTY } from '../contract.js';
import { type ManagerRelease, MANAGER_RELEASES } from '../defaults.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { captured } from './captured.js';
import { type LockfileProject } from './lockfile-project.js';
import { canonicalJson } from './manifest-copy.js';

export interface LockfileDocuments {
  leading: string;
  lockfile: string;
}

const LEADING_DOCUMENTS = /^[\s\S]*^---\r?\n/m;

export function documentsOf(text: string): LockfileDocuments {
  // Constraint: pnpm 12 writes a first document about pnpm itself; it is kept as it is and the last one is the lockfile.
  const leading = LEADING_DOCUMENTS.exec(text)?.[0] ?? EMPTY;

  return { leading, lockfile: text.slice(leading.length) };
}

export function readableLockfile(
  manager: PackageManager,
  lockfile: string,
): string | undefined {
  return manager === PackageManager.Npm ? canonicalJson(lockfile) : lockfile;
}

const LOCKFILE_FORMAT: Readonly<Record<PackageManager, RegExp>> = {
  [PackageManager.Npm]: /^ {2}"lockfileVersion": (\d+)/m,
  [PackageManager.Pnpm]: /^lockfileVersion: '?([\d.]+)/m,
  [PackageManager.YarnClassic]: /^# yarn lockfile v(\d+)/m,
  [PackageManager.YarnBerry]: /^__metadata:\r?\n +version: (\d+)/m,
};

export function releasesFor(
  lockfile: string,
  { manager, declaredMajor }: LockfileProject,
): ManagerRelease[] {
  const format = captured(LOCKFILE_FORMAT[manager], lockfile);

  const releases = MANAGER_RELEASES[manager].filter(
    (release) => release.format === format,
  );

  const isDeclared = ({ version }: ManagerRelease) =>
    version.startsWith(`${declaredMajor ?? EMPTY}.`);

  return [
    ...releases.filter(isDeclared),
    ...releases.filter((release) => !isDeclared(release)),
  ];
}
