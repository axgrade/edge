// Release notes from commits: release.yml runs this before changesets/action, so nobody writes a changeset by hand.
// Each conventional commit that changed a published package's src or package.json becomes one changeset
// (feat: minor, fix/perf: patch, `!` or BREAKING CHANGE: major); the files live only in the CI workspace.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const SELF = 'tools/agent/changesets-from-commits.mjs';
const BUMPS = { feat: 'minor', fix: 'patch', perf: 'patch' };
const HEADER = /^(?<type>\w+)(?:\([^)]*\))?(?<breaking>!)?: (?<summary>.+)$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });

  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }

  return result.stdout.trim();
}

// Changes made before this script was added carry hand-written changesets, so it is a lower bound too.
const introduced = git([
  'log',
  '-1',
  '--format=%H',
  '--diff-filter=A',
  '--',
  SELF,
]);

if (!introduced) {
  throw new Error(
    `${SELF} is not committed; release notes need its first commit as a lower bound`,
  );
}

const commits = new Map();

for (const dir of readdirSync(join(root, 'packages'))) {
  const manifest = JSON.parse(
    readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8'),
  );

  if (manifest.private) {
    continue;
  }

  const released = git([
    'log',
    '-1',
    '--format=%H',
    '-G"version":',
    '--',
    `packages/${dir}/package.json`,
  ]);
  const range = [
    'HEAD',
    `^${introduced}`,
    ...(released ? [`^${released}`] : []),
  ];
  const shas = git([
    'log',
    '--no-merges',
    '--format=%H',
    ...range,
    '--',
    `packages/${dir}/src`,
    `packages/${dir}/package.json`,
  ]);

  for (const sha of shas ? shas.split('\n') : []) {
    commits.set(sha, [...(commits.get(sha) ?? []), manifest.name]);
  }
}

for (const [sha, names] of commits) {
  const [subject, ...rest] = git(['log', '-1', '--format=%B', sha]).split('\n');
  const body = rest.join('\n').trim();
  const header = HEADER.exec(subject)?.groups;
  const bump =
    header?.breaking || BREAKING_FOOTER.test(body)
      ? 'major'
      : BUMPS[header?.type];
  const file = join(root, '.changeset', `commit-${sha.slice(0, 12)}.md`);

  if (!header || !bump || existsSync(file)) {
    continue;
  }

  const releases = names.map((name) => `'${name}': ${bump}`).join('\n');

  writeFileSync(
    file,
    `---\n${releases}\n---\n\n${[header.summary, body].filter(Boolean).join('\n\n')}\n`,
  );
  console.log(`${bump} ${names.join(', ')}: ${subject}`);
}
