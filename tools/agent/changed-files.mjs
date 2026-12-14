// Shared change detection for verify and integrity: files and added lines since a base ref.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const STAGED = '--staged';

function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });

  return result.status === 0 ? result.stdout.trim() : '';
}

function hasCommits(root) {
  return git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== '';
}

// Order: explicit flag, then AGENT_BASE_REF (CI push events), then the fork point with main.
export function resolveBase(root, explicit) {
  const requested = explicit ?? process.env.AGENT_BASE_REF;

  if (requested) {
    return requested;
  }

  if (!hasCommits(root)) {
    return null;
  }

  for (const candidate of ['origin/main', 'main']) {
    const forkPoint = git(root, ['merge-base', 'HEAD', candidate]);

    if (forkPoint) {
      return forkPoint;
    }
  }

  return 'HEAD';
}

function parseStatus(line) {
  const [status, ...paths] = line.split('\t');

  return {
    path: paths.at(-1),
    state: status.startsWith('D') ? 'deleted' : 'changed',
  };
}

function untracked(root) {
  return git(root, ['ls-files', '--others', '--exclude-standard'])
    .split('\n')
    .filter(Boolean)
    .map((path) => ({ path, state: 'changed' }));
}

export function changedFiles(root, base) {
  if (base === STAGED) {
    return git(root, ['diff', '--cached', '--name-status', '--find-renames'])
      .split('\n')
      .filter(Boolean)
      .map(parseStatus);
  }

  if (base === null) {
    return [
      ...git(root, ['ls-files', '--cached'])
        .split('\n')
        .filter(Boolean)
        .map((path) => ({ path, state: 'changed' })),
      ...untracked(root),
    ];
  }

  const tracked = git(root, ['diff', '--name-status', '--find-renames', base])
    .split('\n')
    .filter(Boolean)
    .map(parseStatus);

  return [...tracked, ...untracked(root)];
}

export function addedLines(root, base, path) {
  const isWholeFileNew =
    base === null || untracked(root).some((file) => file.path === path);

  if (isWholeFileNew) {
    return readFileSync(join(root, path), 'utf8').split('\n');
  }

  const args =
    base === STAGED
      ? ['diff', '--cached', '--unified=0', '--', path]
      : ['diff', '--unified=0', base, '--', path];

  return git(root, args)
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1));
}
