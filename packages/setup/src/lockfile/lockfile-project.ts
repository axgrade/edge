import { EMPTY, PACKAGE_JSON } from '../contract.js';
import { LockfileName } from '../enums/lockfile-name.enum.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { type Repository } from '../repository.js';
import { directoryOf, fileNameOf, pathIn } from '../site-path.js';
import { literalText, parseJsonObject, propertyOf } from '../syntax.js';

export interface LockfileProject {
  manager: PackageManager;
  root: string;
  path: string;
  declaredMajor: string | undefined;
}

export function findLockfileProject(
  repository: Repository,
  siteRoot: string,
): LockfileProject | LockfileRefusalReason {
  const root = lockfileRootOf(repository, siteRoot);

  if (root === undefined) {
    return LockfileRefusalReason.LockfileMissing;
  }

  const [path = EMPTY, ...others] = lockfilesIn(repository, root);
  const manager = managerOf(path, repository.text(path) ?? EMPTY);
  const declared = declaredManagerOf(repository, root);

  const isDeclaredOther =
    declared !== undefined && !isSameManager(declared, manager);

  return others.length > 0 || manager === undefined || isDeclaredOther
    ? LockfileRefusalReason.ManagerUnclear
    : { manager, root, path, declaredMajor: declared?.major };
}

function lockfileRootOf(
  repository: Repository,
  directory: string,
): string | undefined {
  // Constraint: hosting platforms use the lockfile nearest to the site, going up.
  if (lockfilesIn(repository, directory).length > 0) {
    return directory;
  }

  return directory === EMPTY
    ? undefined
    : lockfileRootOf(repository, directoryOf(directory));
}

function lockfilesIn(repository: Repository, directory: string): string[] {
  return repository.existing(directory, Object.values(LockfileName));
}

const BERRY_METADATA = /^__metadata:/m;

function managerOf(path: string, lockfile: string): PackageManager | undefined {
  const yarn = BERRY_METADATA.test(lockfile)
    ? PackageManager.YarnBerry
    : PackageManager.YarnClassic;

  return new Map<string, PackageManager>([
    [LockfileName.Npm, PackageManager.Npm],
    [LockfileName.Pnpm, PackageManager.Pnpm],
    [LockfileName.Yarn, yarn],
  ]).get(fileNameOf(path));
}

interface DeclaredManager {
  name: string;
  major: string;
}

const DECLARED_MANAGER = /^([a-z]+)@(\d+)\./;

function declaredManagerOf(
  repository: Repository,
  root: string,
): DeclaredManager | undefined {
  const packageJson = repository.text(pathIn(root, PACKAGE_JSON)) ?? EMPTY;
  const fields = parseJsonObject(packageJson);
  const field = fields && propertyOf(fields, PackageField.PackageManager);

  if (field === undefined) {
    return undefined;
  }

  const [, name = EMPTY, major = EMPTY] =
    DECLARED_MANAGER.exec(literalText(field) ?? EMPTY) ?? [];

  return { name, major };
}

const YARN = 'yarn';
const YARN_CLASSIC_MAJOR = '1';

function isSameManager(
  { name, major }: DeclaredManager,
  manager: string | undefined,
): boolean {
  if (name !== YARN) {
    return name === manager;
  }

  return major === YARN_CLASSIC_MAJOR
    ? manager === PackageManager.YarnClassic
    : manager === PackageManager.YarnBerry;
}
