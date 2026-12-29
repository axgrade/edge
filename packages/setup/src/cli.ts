#!/usr/bin/env node
/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { GitWorktree } from './command/git-worktree.js';
import { PackageInstaller } from './command/package-installer.js';
import { SetupCommand } from './command/setup-command.js';
import { Terminal } from './command/terminal.js';
import { EMPTY, LINE_FEED } from './contract.js';
import { CommandText } from './enums/command-text.enum.js';

const GIT = 'git';
const SHOW_PLACE = 'rev-parse --show-toplevel --show-prefix';
const TEXT_OPTION = 'string';
const ENCODING = 'utf8';

const { values: options, positionals: hosts } = parseArgs({
  allowPositionals: true,
  options: { site: { type: TEXT_OPTION } },
});

const terminal = new Terminal({
  input: process.stdin,
  output: process.stdout,
});

const [root = EMPTY, currentDirectory = EMPTY] = spawnSync(
  GIT,
  SHOW_PLACE.split(/ /),
  { encoding: ENCODING },
).stdout.split(LINE_FEED);

if (hosts.length === 0) {
  terminal.write(CommandText.Usage);
  process.exitCode = 1;
} else if (root === EMPTY) {
  terminal.write(CommandText.NotGit);
  process.exitCode = 1;
} else {
  const command = new SetupCommand({
    worktree: new GitWorktree(root),
    installer: new PackageInstaller(root),
    terminal,
  });

  const isDone = await command.run({
    hosts,
    siteRoot: options.site ?? (currentDirectory || undefined),
  });

  process.exitCode = isDone ? 0 : 1;
}
