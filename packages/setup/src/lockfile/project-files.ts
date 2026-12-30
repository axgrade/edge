import { EMPTY, PACKAGE_JSON } from '../contract.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { SettingsFile } from '../enums/settings-file.enum.js';
import { type Repository } from '../repository.js';
import { type SourceFile } from '../setup-plan.js';
import { isInside, pathIn } from '../site-path.js';
import { type LockfileProject } from './lockfile-project.js';
import { copyManifest } from './manifest-copy.js';
import { copyClassicYarnrc, copyNpmrc } from './npmrc-copy.js';
import { type SettingsCopy } from './settings-copy.js';
import { copyBerryYarnrc, copyPnpmWorkspace } from './yaml-settings-copy.js';

export interface ProjectScope {
  project: LockfileProject;
  siteRoot: string;
  members: readonly string[];
}

export interface ProjectCopy {
  files: readonly SourceFile[];
  problem: LockfileRefusalReason | undefined;
}

interface FileCopy extends SettingsCopy {
  path: string;
}

type SettingsCopier = (source: string) => SettingsCopy;

const NPMRC: readonly [SettingsFile, SettingsCopier] = [
  SettingsFile.Npmrc,
  copyNpmrc,
];

const SETTINGS: Readonly<
  Record<PackageManager, ReadonlyMap<SettingsFile, SettingsCopier>>
> = {
  [PackageManager.Npm]: new Map([NPMRC]),
  [PackageManager.Pnpm]: new Map([
    NPMRC,
    [SettingsFile.PnpmWorkspace, copyPnpmWorkspace],
    [SettingsFile.PnpmHook, refuseHook],
    [SettingsFile.PnpmModuleHook, refuseHook],
  ]),
  [PackageManager.YarnClassic]: new Map([
    NPMRC,
    [SettingsFile.YarnClassic, copyClassicYarnrc],
  ]),
  [PackageManager.YarnBerry]: new Map([
    [SettingsFile.YarnBerry, copyBerryYarnrc],
  ]),
};

function refuseHook(): SettingsCopy {
  return {
    content: EMPTY,
    problem: LockfileRefusalReason.SettingsUnsupported,
  };
}

export function copyProjectFiles(
  repository: Repository,
  scope: ProjectScope,
): ProjectCopy {
  const copies = [
    ...settingsCopies(repository, scope),
    ...manifestCopies(repository, scope),
  ];

  return {
    files: copies.map(({ path, content }) => ({ path, content })),
    problem: copies.find(({ problem }) => problem !== undefined)?.problem,
  };
}

function settingsCopies(
  repository: Repository,
  { project, siteRoot }: ProjectScope,
): FileCopy[] {
  const directories = [...new Set([project.root, siteRoot])];

  return [...SETTINGS[project.manager]].flatMap(([name, copy]) =>
    directories
      .flatMap((directory) => repository.existing(directory, [name]))
      .map((path) => ({
        path,
        ...copy(repository.text(path) ?? EMPTY),
      })),
  );
}

function directoryIn(root: string, member: string): string {
  return member === EMPTY ? root : pathIn(root, member);
}

function manifestCopies(
  repository: Repository,
  { project, members }: ProjectScope,
): FileCopy[] {
  // Constraint: only the lockfile of classic Yarn does not name the packages of the workspace.
  const directories =
    project.manager === PackageManager.YarnClassic
      ? repository
          .packageRoots()
          .filter((directory) => isInside(directory, project.root))
      : [EMPTY, ...members].map((member) => directoryIn(project.root, member));

  return [...new Set(directories)]
    .map((directory) => pathIn(directory, PACKAGE_JSON))
    .flatMap((path) => {
      const source = repository.text(path);

      return source === undefined
        ? []
        : [{ path, ...copyManifest(source, project.manager) }];
    });
}
