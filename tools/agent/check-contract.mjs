#!/usr/bin/env node
// The manifest contract is the backend's published JSON Schema, pinned by SHA-256 (ADR-287 §2).
// Fails when the schema drifts from its pin or the core supports a different major version.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pin = JSON.parse(
  readFileSync(join(root, 'contracts/edge-manifest.pin.json'), 'utf8'),
);
const coreVersion = readFileSync(
  join(root, 'packages/core/src/contract-version.ts'),
  'utf8',
);
const coreMajor = /SUPPORTED_CONTRACT_MAJOR = (\d+);/.exec(coreVersion)?.[1];
const pinnedMajor = /^edge-manifest\/(\d+)$/.exec(pin.contractVersion)?.[1];
const schemaPath = join(root, pin.schema);
const problems = [];

if (coreMajor !== pinnedMajor) {
  problems.push(
    `core supports edge-manifest/${String(coreMajor)} but the pin is ${pin.contractVersion}`,
  );
}

if (pin.sha256 === null) {
  if (existsSync(schemaPath)) {
    problems.push(
      `${pin.schema} exists but the pin has no sha256; run pnpm contract:pull`,
    );
  }
} else if (!existsSync(schemaPath)) {
  problems.push(`${pin.schema} is missing; run pnpm contract:pull`);
} else {
  const actual = createHash('sha256')
    .update(readFileSync(schemaPath))
    .digest('hex');

  if (actual !== pin.sha256) {
    problems.push(
      `${pin.schema} sha256 ${actual} differs from the pin ${String(pin.sha256)}`,
    );
  }
}

if (problems.length > 0) {
  process.stderr.write(`Contract check failed:\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}

process.stdout.write(
  pin.sha256 === null
    ? `contract: ${pin.contractVersion} pending (schema not published yet)\n`
    : `contract: ${pin.contractVersion} pinned\n`,
);
