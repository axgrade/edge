#!/usr/bin/env node
// Bundle size budget: fails the package build when the gzipped JavaScript in dist/ grows past
// the budget, so the core stays small enough to audit and to ship inside every host (AXG-591).
// Usage (from a package directory): node ../../tools/agent/check-bundle-size.mjs <budget-bytes>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const budget = Number(process.argv[2]);

if (!Number.isInteger(budget) || budget <= 0) {
  process.stderr.write(
    'Usage: check-bundle-size.mjs <budget-bytes> (gzipped dist/**/*.js)\n',
  );
  process.exit(1);
}

const sources = readdirSync('dist', { recursive: true })
  .filter((path) => path.endsWith('.js'))
  .sort()
  .map((path) => readFileSync(join('dist', path)));
const gzipped = gzipSync(Buffer.concat(sources), { level: 9 }).byteLength;

if (gzipped > budget) {
  process.stderr.write(
    `bundle size: ${String(gzipped)} B gzipped exceeds the budget of ${String(budget)} B\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `bundle size: ${String(gzipped)} B gzipped (budget ${String(budget)} B)\n`,
);
