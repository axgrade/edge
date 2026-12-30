import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitWorktree } from '../../src/command/git-worktree.js';
import { SetupCommand } from '../../src/command/setup-command.js';
import { FakeInstaller } from './fake-installer.js';
import { FakeTerminal } from './fake-terminal.js';
import { PNPM } from './lockfiles.js';
import { HOST, nextPackage } from './repositories.js';

const PAGE = 'app/page.jsx';

const COMMIT =
  '-c user.name=Test -c user.email=test@shop.example -c commit.gpgsign=false commit --quiet --no-verify -m site';

export interface CommandRun {
  isDone: boolean;
  text: string;
  installs: number;
}

export function git(root: string, command: string): void {
  execFileSync('git', command.split(' '), { cwd: root });
}

export async function createSite(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'axgrade-setup-test-'));

  await mkdir(join(root, 'app'));

  await Promise.all([
    writeFile(join(root, 'package.json'), nextPackage()),
    writeFile(join(root, PNPM.name), PNPM.before),
    writeFile(join(root, PAGE), ''),
  ]);

  git(root, 'init --quiet');
  git(root, 'add .');
  git(root, COMMIT);

  return root;
}

export async function runCommand(
  root: string,
  answer: boolean,
): Promise<CommandRun> {
  const terminal = new FakeTerminal(answer);
  const installer = new FakeInstaller();
  const worktree = new GitWorktree(root);
  const command = new SetupCommand({ worktree, terminal, installer });
  const isDone = await command.run({ hosts: [HOST], siteRoot: undefined });

  return {
    isDone,
    text: terminal.text,
    installs: installer.installed.length,
  };
}
