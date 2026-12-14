#!/usr/bin/env node
// Change-scoped quality gate for humans and agents.
// Usage: pnpm verify [--base <ref>] [--tests]
// Runs: integrity → agent references → prettier (changed files) → ESLint (changed files)
//       → guardrail fixtures (when lint policy changed) → package policy → contract pin
//       → typecheck → build → unit tests related to the change (only in CI or with --tests).
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedFiles, resolveBase } from './changed-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const baseIndex = args.indexOf('--base');
const base = resolveBase(
  root,
  baseIndex >= 0 ? args[baseIndex + 1] : undefined,
);
const TAIL_LINES = 40;

const files = changedFiles(root, base);
const live = files
  .filter(({ state }) => state !== 'deleted')
  .map(({ path }) => path);
const touched = (pattern) => files.some(({ path }) => pattern.test(path));

function run(command, commandArgs) {
  const started = Date.now();
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  });

  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
    seconds: ((Date.now() - started) / 1000).toFixed(1),
  };
}

function tail(text) {
  const lines = text.split('\n');

  return lines.length > TAIL_LINES
    ? [
        `… ${String(lines.length - TAIL_LINES)} earlier lines omitted`,
        ...lines.slice(-TAIL_LINES),
      ].join('\n')
    : text;
}

const baseArgs = base === null ? [] : ['--base', base];
const steps = [
  ['integrity', () => run('node', ['tools/agent/integrity.mjs', ...baseArgs])],
  ['agent references', () => run('node', ['tools/agent/check-references.mjs'])],
];

const formattable = live.filter((path) =>
  /\.(ts|mts|mjs|cjs|js|json|md|ya?ml)$/.test(path),
);

if (formattable.length > 0) {
  steps.push([
    `prettier --write (${String(formattable.length)} files)`,
    () =>
      run('pnpm', [
        'exec',
        'prettier',
        '--write',
        '--log-level',
        'warn',
        '--ignore-unknown',
        ...formattable,
      ]),
  ]);
}

const lintable = live.filter((path) => /\.(ts|mts|mjs|cjs|js)$/.test(path));

if (lintable.length > 0) {
  steps.push([
    `eslint (${String(lintable.length)} files)`,
    () =>
      run('pnpm', [
        'exec',
        'eslint',
        '--cache',
        '--cache-location',
        'node_modules/.cache/eslint/',
        '--max-warnings=0',
        '--no-warn-ignored',
        ...lintable,
      ]),
  ]);
}

if (touched(/^(tools\/eslint\/|eslint\.config\.mjs$)/)) {
  steps.push([
    'guardrail fixtures',
    () => run('node', ['tools/eslint/check-guardrail-fixtures.mjs']),
  ]);
}

if (touched(/^packages\/[^/]+\/package\.json$|^tools\/agent\/check-packages/)) {
  steps.push([
    'package policy',
    () => run('node', ['tools/agent/check-packages.mjs']),
  ]);
}

if (touched(/^contracts\/|^packages\/core\/src\/contract-version\.ts$/)) {
  steps.push([
    'contract pin',
    () => run('node', ['tools/agent/check-contract.mjs']),
  ]);
}

const packageChanged = touched(/^packages\/|^tsconfig/);

if (packageChanged) {
  steps.push(['typecheck', () => run('pnpm', ['-s', 'typecheck'])]);
  // Order: hosts import the built core, so build before their tests.
  steps.push(['build', () => run('pnpm', ['-s', 'build'])]);
}

// Constraint: tests run in CI (or on request), not on every local or agent verify (human decision 2026-12-14).
if (packageChanged && (process.env.CI || args.includes('--tests'))) {
  steps.push([
    'unit tests (related)',
    () =>
      run('pnpm', [
        'exec',
        'vitest',
        'related',
        '--run',
        '--passWithNoTests',
        ...live.filter((path) => path.startsWith('packages/')),
      ]),
  ]);
}

let failed = false;

for (const [name, step] of steps) {
  const { ok, output, seconds } = step();

  process.stdout.write(`${ok ? '✓' : '✗'} ${name} (${seconds}s)\n`);

  if (!ok) {
    failed = true;
    process.stdout.write(`${tail(output)}\n`);
  }
}

process.stdout.write(`verify: ${failed ? 'FAIL' : 'PASS'}\n`);
process.exit(failed ? 1 : 0);
