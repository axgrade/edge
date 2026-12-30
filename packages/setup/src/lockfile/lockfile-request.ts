import { EMPTY } from '../contract.js';
import { type ManagerRelease } from '../defaults.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { Repository } from '../repository.js';
import { type SetupPlan, type SourceFile } from '../setup-plan.js';
import { lockedProblem } from './locked-problem.js';
import { isOnlyAddition } from './lockfile-addition.js';
import {
  findLockfileProject,
  type LockfileProject,
} from './lockfile-project.js';
import { documentsOf, readableLockfile, releasesFor } from './lockfile-text.js';
import { type LockfileInput } from './lockfile-update.js';
import { type LockfileView } from './lockfile-view.js';
import { copyProjectFiles } from './project-files.js';
import { readLockfile } from './read-lockfile.js';

export interface LockfileRequest {
  project: LockfileProject;
  releases: readonly ManagerRelease[];
  files: readonly SourceFile[];
  leading: string;
  before: LockfileView;
  siteDirectory: string;
  added: readonly string[];
}

export function lockfileRequestOf({
  files,
  plan,
}: LockfileInput): LockfileRequest | LockfileRefusalReason {
  const repository = new Repository([...files, ...plan.files]);
  const project = findLockfileProject(repository, plan.siteRoot);

  return typeof project === 'string'
    ? project
    : projectRequest({ repository, project, plan });
}

interface ProjectParts {
  repository: Repository;
  project: LockfileProject;
  plan: SetupPlan;
}

function projectRequest({
  repository,
  project,
  plan,
}: ProjectParts): LockfileRequest | LockfileRefusalReason {
  const { siteRoot, dependencies } = plan;
  const text = repository.text(project.path) ?? EMPTY;
  const { leading, lockfile } = documentsOf(text);
  const readable = readableLockfile(project.manager, lockfile) ?? EMPTY;
  const releases = releasesFor(readable, project);
  const before = readLockfile(project.manager, readable);
  const members = before.importers.map(({ directory }) => directory);
  const copies = copyProjectFiles(repository, { project, siteRoot, members });

  const problem =
    releases.length === 0
      ? LockfileRefusalReason.LockfileVersionUnsupported
      : (lockedProblem(project.manager, readable) ?? copies.problem);

  return (
    problem ?? {
      project,
      releases,
      files: [...copies.files, { path: project.path, content: lockfile }],
      leading,
      before,
      siteDirectory: relativeTo(project.root, siteRoot),
      added: dependencies.map(({ name }) => name),
    }
  );
}

export function isAddition(
  { project, before, siteDirectory, added }: LockfileRequest,
  lockfile: string,
): boolean {
  const readable = readableLockfile(project.manager, lockfile);

  return (
    readable !== undefined &&
    lockedProblem(project.manager, readable) === undefined &&
    isOnlyAddition({
      before,
      after: readLockfile(project.manager, readable),
      siteDirectory,
      added,
    })
  );
}

function relativeTo(root: string, directory: string): string {
  return root === EMPTY ? directory : directory.slice(root.length + 1);
}
