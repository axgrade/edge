import { LOCKFILE_REFUSAL_MESSAGES } from '../defaults.js';
import { CommandText } from '../enums/command-text.enum.js';
import { PlanKind } from '../enums/plan-kind.enum.js';
import {
  findLockfileProject,
  type LockfileProject,
} from '../lockfile/lockfile-project.js';
import { planSetup } from '../plan-setup.js';
import { Repository } from '../repository.js';
import { type SetupPlan, type SourceFile } from '../setup-plan.js';
import { type WorktreePort } from './git-worktree.js';
import {
  installCommandOf,
  linesOf,
  refusalText,
  reviewText,
  variablesText,
} from './messages.js';
import { type InstallerPort } from './package-installer.js';
import { type TerminalPort } from './terminal.js';

export interface SetupCommandDeps {
  worktree: WorktreePort;
  installer: InstallerPort;
  terminal: TerminalPort;
}

export interface CommandOptions {
  hosts: readonly string[];
  siteRoot: string | undefined;
}

export class SetupCommand {
  constructor(private readonly deps: SetupCommandDeps) {}

  async run({ hosts, siteRoot }: CommandOptions): Promise<boolean> {
    const files = this.deps.worktree.read();
    const plan = planSetup({ files, siteRoot, hosts });

    if (plan.kind === PlanKind.Refused) {
      return this.stop(refusalText(plan));
    }

    if (plan.files.length === 0) {
      this.deps.terminal.write(
        linesOf([CommandText.AlreadyInstalled, variablesText(plan)]),
      );

      return true;
    }

    const project = this.projectOf(files, plan);

    return project !== undefined && (await this.apply(plan, project));
  }

  private projectOf(
    files: readonly SourceFile[],
    plan: SetupPlan,
  ): LockfileProject | undefined {
    const project = findLockfileProject(new Repository(files), plan.siteRoot);

    if (typeof project === 'string') {
      this.stop(
        linesOf([LOCKFILE_REFUSAL_MESSAGES[project], CommandText.Refused]),
      );

      return undefined;
    }

    const unsaved = this.deps.worktree.unsaved([
      ...plan.files.map(({ path }) => path),
      project.path,
    ]);

    if (unsaved.length > 0) {
      this.stop(linesOf([CommandText.Unsaved, unsaved]));

      return undefined;
    }

    return project;
  }

  private async apply(
    plan: SetupPlan,
    project: LockfileProject,
  ): Promise<boolean> {
    const { terminal, worktree, installer } = this.deps;

    terminal.write(
      linesOf(plan.files.map((file) => worktree.difference(file))),
    );

    terminal.write(reviewText(plan, project.manager));

    if (!(await terminal.confirm(CommandText.Confirm))) {
      return this.stop(CommandText.Refused);
    }

    worktree.write(plan.files);

    if (!installer.install(project)) {
      return this.stop(
        linesOf([CommandText.InstallFailed, installCommandOf(project.manager)]),
      );
    }

    terminal.write(linesOf([CommandText.Written, variablesText(plan)]));

    return true;
  }

  private stop(text: string): false {
    this.deps.terminal.write(text);

    return false;
  }
}
