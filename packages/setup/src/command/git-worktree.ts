/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMPTY, LINE_FEED, NO_FILE } from '../contract.js';
import { FileChangeKind } from '../enums/file-change-kind.enum.js';
import { listLockfileFiles } from '../lockfile/lockfile-files.js';
import { listNeededFiles } from '../needed-files.js';
import { type FileChange, type SourceFile } from '../setup-plan.js';

const GIT = 'git';
const ENCODING = 'utf8';
const STANDARD_INPUT = '-';
const LIST_FILES = 'ls-files -z --cached --others --exclude-standard';

const LIST_UNSAVED =
  '--literal-pathspecs status --porcelain --untracked-files=all --';

const SHOW_DIFFERENCE = 'diff --no-index --no-ext-diff --no-textconv --';
const FIRST_HUNK = '@@';
const OUTPUT_LIMIT = 268_435_456;

interface GitRequest {
  command: string;
  paths?: readonly string[];
  input?: string;
}

export interface WorktreePort {
  read(): SourceFile[];
  unsaved(paths: readonly string[]): string;
  difference(file: FileChange): string;
  write(files: readonly SourceFile[]): void;
}

export class GitWorktree implements WorktreePort {
  constructor(private readonly root: string) {}

  read(): SourceFile[] {
    const tree = this.git({ command: LIST_FILES }).split(/\0/);

    const needed = new Set([
      ...listNeededFiles(tree),
      ...listLockfileFiles(tree),
    ]);

    // Constraint: git also lists a tracked file that was deleted from the disk.
    return [...needed]
      .filter((path) => existsSync(join(this.root, path)))
      .map((path) => ({
        path,
        content: readFileSync(join(this.root, path), ENCODING),
      }));
  }

  unsaved(paths: readonly string[]): string {
    return this.git({ command: LIST_UNSAVED, paths });
  }

  difference({ path, change, content }: FileChange): string {
    const current = change === FileChangeKind.Created ? NO_FILE : path;

    const difference = this.git({
      command: SHOW_DIFFERENCE,
      paths: [current, STANDARD_INPUT],
      input: content,
    });

    return `${path}${LINE_FEED}${difference.slice(difference.indexOf(FIRST_HUNK))}`;
  }

  write(files: readonly SourceFile[]): void {
    for (const { path, content } of files) {
      writeFileSync(join(this.root, path), content);
    }
  }

  private git({ command, paths = [], input = EMPTY }: GitRequest): string {
    const { status, error, stdout, stderr } = spawnSync(
      GIT,
      [...command.split(/ /), ...paths],
      { cwd: this.root, encoding: ENCODING, input, maxBuffer: OUTPUT_LIMIT },
    );

    // Constraint: git diff ends with 1 when there is a difference, and git can warn about line endings when it succeeds.
    if (status === null || status > 1) {
      throw new Error(`git failed: ${error?.message ?? stderr}`);
    }

    return stdout;
  }
}
