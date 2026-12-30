/// <reference types="node" />
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { type ManagerRelease } from '../defaults.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { type SourceFile } from '../setup-plan.js';
import { type LockfileProject } from './lockfile-project.js';
import {
  commandNameOf,
  lockfileArgumentsOf,
  managerEnvironment,
  toolArgumentsOf,
} from './manager-command.js';
import { type ProcessOutcome, type ProcessPort } from './process-runner.js';

export interface ManagerRunDeps {
  runner: ProcessPort;
  proxy: string | undefined;
  release: ManagerRelease;
  directory: string;
  signal: AbortSignal;
}

export interface RelockInput {
  project: LockfileProject;
  files: readonly SourceFile[];
}

export interface Relocked {
  lockfile: string;
}

export interface RelockFailure {
  reason: LockfileRefusalReason;
}

const { PATH: SEARCH_PATH } = process.env;
const NPM = 'npm';
const PROJECT = 'project';
const TOOLS = 'tools';
const HOME = 'home';
const BINARIES = 'node_modules/.bin';
const ENCODING = 'utf8';

// Constraint: what npm, pnpm and Yarn print when a release is inside the site's waiting period.
const TOO_RECENT =
  /MINIMUM_RELEASE_AGE|NO_MATURE_MATCHING|quarantined|with a date before/;

export class ManagerRun {
  private readonly project: string;
  private readonly tools: string;
  private readonly home: string;

  constructor(private readonly deps: ManagerRunDeps) {
    this.project = join(deps.directory, PROJECT);
    this.tools = join(deps.directory, TOOLS);
    this.home = join(deps.directory, HOME);
  }

  async relock({
    project,
    files,
  }: RelockInput): Promise<Relocked | RelockFailure> {
    const { name, version } = this.deps.release;

    await this.writeProject(files);

    const installed = await this.run(NPM, {
      arguments: toolArgumentsOf(`${name}@${version}`),
      directory: this.tools,
    });

    if (!installed.isSuccess) {
      return { reason: LockfileRefusalReason.ManagerFailed };
    }

    const locked = await this.run(
      join(this.tools, BINARIES, commandNameOf(project.manager)),
      {
        arguments: lockfileArgumentsOf(project.manager),
        directory: join(this.project, project.root),
      },
    );

    if (!locked.isSuccess) {
      return {
        reason: TOO_RECENT.test(locked.output)
          ? LockfileRefusalReason.ReleaseTooRecent
          : LockfileRefusalReason.ManagerFailed,
      };
    }

    return {
      lockfile: await readFile(join(this.project, project.path), ENCODING),
    };
  }

  private async writeProject(files: readonly SourceFile[]): Promise<void> {
    await Promise.all(
      [this.tools, this.home].map((directory) =>
        mkdir(directory, { recursive: true }),
      ),
    );

    await Promise.all(
      files.map(async ({ path, content }) => {
        const target = join(this.project, path);

        if (!target.startsWith(`${this.project}${sep}`)) {
          throw new Error(`Path outside the repository: ${path}`);
        }

        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, content);
      }),
    );
  }

  private async run(
    command: string,
    place: ManagerPlace,
  ): Promise<ProcessOutcome> {
    const { runner, proxy, signal } = this.deps;

    const outcome = await runner.run({
      command,
      ...place,
      environment: managerEnvironment({
        home: this.home,
        path: SEARCH_PATH,
        proxy,
      }),
      signal,
    });

    signal.throwIfAborted();

    return outcome;
  }
}

interface ManagerPlace {
  arguments: readonly string[];
  directory: string;
}
