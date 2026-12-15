#!/usr/bin/env node
// Flags changes that make checks pass by weakening them instead of fixing code.
// Usage: node tools/agent/integrity.mjs [--base <ref> | --staged]
// Intentional exceptions (requested by a human): AGENT_ALLOW_PROTECTED=1.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatedConfigs } from './package-template.mjs';
import {
  addedLines,
  changedFiles,
  resolveBase,
  STAGED,
} from './changed-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const PROTECTED = [
  /^eslint\.config\.mjs$/,
  /^tools\/eslint\//,
  /^tools\/agent\/(integrity|verify|changed-files|package-template)\.mjs$/,
  /^(packages\/[^/]+\/)?tsconfig[^/]*\.json$/,
  /^(packages\/[^/]+\/)?vitest\.config\.mts$/,
  /^\.husky\//,
  /^\.lintstagedrc\.json$/,
  /^\.github\/(workflows\/|CODEOWNERS$|dependabot\.yml$)/,
  // Constraint: supply-chain settings (release age, install scripts, engine strictness).
  /^(pnpm-workspace\.yaml|\.npmrc)$/,
  // Constraint: the contract changes only by pulling the backend's published schema (ADR-287 §2).
  /^contracts\//,
];

const CODE = /^packages\/.*\.(ts|mts|cts|js|mjs|cjs)$/;
const TEST = /^packages\/[^/]+\/test\//;
const BACKUP_FILE = /(-e|\.orig|\.rej|\.bak|~)$/;

const LINE_RULES = [
  { pattern: /eslint-disable/, message: 'adds an eslint-disable directive' },
  {
    pattern: /@ts-(ignore|expect-error|nocheck)/,
    message: 'suppresses a TypeScript error',
  },
  {
    pattern: /\bas\s+any\b|\bas\s+unknown\s+as\b/,
    message: 'adds an unsafe type assertion',
    productionOnly: true,
  },
  {
    pattern:
      /\b(describe|it|test)\.(skip|only|todo)\s*\(|\bx(it|describe|test)\s*\(/,
    message: 'skips or focuses tests',
    testOnly: true,
  },
  {
    pattern: /(istanbul|c8|v8) ignore/,
    message: 'hides code from coverage',
  },
];

const args = process.argv.slice(2);
const base = args.includes(STAGED)
  ? STAGED
  : resolveBase(root, args[args.indexOf('--base') + 1] || undefined);
const allowProtected = process.env.AGENT_ALLOW_PROTECTED === '1';
const files = changedFiles(root, base);
const problems = [];
const GENERATED_CONFIG =
  /^packages\/([a-z][a-z0-9-]*)\/(tsconfig\.json|tsconfig\.build\.json|vitest\.config\.mts)$/;

// Constraint: a config byte-identical to `pnpm new:package` output is the generator's, not a hand edit, so it needs no approval.
function isGeneratedConfig(path) {
  const match = GENERATED_CONFIG.exec(path);

  if (!match || !existsSync(resolve(root, path))) {
    return false;
  }

  const [, directory, name] = match;
  const content = readFileSync(resolve(root, path), 'utf8');

  return [false, true].some(
    (runsOnNode) => generatedConfigs(directory, runsOnNode)[name] === content,
  );
}

for (const { path, state } of files) {
  if (BACKUP_FILE.test(path) && state !== 'deleted') {
    problems.push(`${path}: editor or merge backup file; delete it`);
  }

  if (
    !allowProtected &&
    PROTECTED.some((pattern) => pattern.test(path)) &&
    !isGeneratedConfig(path)
  ) {
    problems.push(
      `${path}: protected check configuration changed (needs a human; AGENT_ALLOW_PROTECTED=1)`,
    );
  }

  if (state === 'deleted' || !CODE.test(path)) {
    continue;
  }

  const isTest = TEST.test(path);
  const rules = LINE_RULES.filter(
    ({ productionOnly, testOnly }) =>
      !(productionOnly && isTest) && !(testOnly && !isTest),
  );

  for (const line of addedLines(root, base, path)) {
    for (const { pattern, message } of rules) {
      if (pattern.test(line)) {
        problems.push(`${path}: ${message}: ${line.trim()}`);
      }
    }
  }
}

if (problems.length > 0) {
  process.stderr.write(`Integrity check failed:\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}

process.stdout.write(`integrity: ${String(files.length)} files checked\n`);
