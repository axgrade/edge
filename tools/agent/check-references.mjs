#!/usr/bin/env node
// Fails when agent instructions cite repository paths that no longer exist.
// Keeps the pattern catalog honest as code moves.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ROOTS = [
  'packages/',
  'contracts/',
  '.github/',
  'tools/',
  '.agents/',
  'docs/',
];

function markdownFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      return markdownFiles(path);
    }
    return path.endsWith('.md') ? [path] : [];
  });
}

function citedPaths(text) {
  const paths = [];
  for (const [, span] of text.matchAll(/`([^`\n]+)`/g)) {
    const candidate = span.split(':')[0].trim();
    if (!ROOTS.some((prefix) => candidate.startsWith(prefix))) {
      continue;
    }
    if (/[<>*{}\s]|\.\.\./.test(candidate)) {
      continue; // templates such as features/<op>/ or globs are not concrete paths
    }
    paths.push(candidate);
  }
  return paths;
}

const sources = [
  join(root, 'AGENTS.md'),
  join(root, 'README.md'),
  join(root, 'CONTRIBUTING.md'),
  ...['.agents', 'docs']
    .map((directory) => join(root, directory))
    .filter((directory) => existsSync(directory))
    .flatMap(markdownFiles),
].filter((path) => existsSync(path));

const missing = [];
for (const source of sources) {
  for (const cited of citedPaths(readFileSync(source, 'utf8'))) {
    if (!existsSync(join(root, cited))) {
      missing.push(`${relative(root, source)}: ${cited}`);
    }
  }
}

if (missing.length > 0) {
  process.stderr.write(
    `Stale paths in agent instructions:\n  ${missing.join('\n  ')}\n`,
  );
  process.exit(1);
}
process.stdout.write(`Agent references OK (${sources.length} files).\n`);
