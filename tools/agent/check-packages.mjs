#!/usr/bin/env node
// Package policy: every published package is ESM, Apache-2.0, ships only dist, publishes
// with npm provenance, and depends on nothing outside this repository except peer frameworks.
// The core has no dependencies at all: it runs on the Fetch API (ADR-287 §1).
// A package stays "private" until a maintainer releases it (.agents/references/release.md).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SCOPE = '@axgrade/edge-';
const LICENSE = 'Apache-2.0';
const REPOSITORY = 'git+https://github.com/axgrade/edge.git';
// Constraint: @axgrade/setup runs in a terminal or the backend, never inside a site (docs/decisions/0003-setup-package-dependencies.md).
const EXCEPTIONS = {
  setup: {
    name: '@axgrade/setup',
    dependencies: ['@babel/parser', '@babel/types', 'semver'],
  },
};

function packageProblems(directory, manifest) {
  const problems = [];
  const expect = (condition, message) => {
    if (!condition) {
      problems.push(`packages/${directory}: ${message}`);
    }
  };
  const exception = EXCEPTIONS[directory];
  const ownDependencies = Object.entries(manifest.dependencies ?? {}).filter(
    ([name]) => !exception?.dependencies.includes(name),
  );

  expect(
    exception
      ? manifest.name === exception.name
      : manifest.name?.startsWith(SCOPE),
    `name must ${exception ? `be ${exception.name}` : `start with ${SCOPE}`}`,
  );
  expect(manifest.license === LICENSE, `license must be ${LICENSE}`);
  expect(manifest.type === 'module', 'type must be "module" (ESM only)');
  expect(manifest.sideEffects === false, 'sideEffects must be false');
  expect(
    manifest.exports?.['.']?.['@axgrade/source'] === './src/index.ts',
    'exports["."] must start with "@axgrade/source": "./src/index.ts" (workspace typecheck without a build)',
  );
  expect(
    JSON.stringify(manifest.files) === JSON.stringify(['dist']),
    'files must be ["dist"]',
  );
  expect(manifest.engines?.node !== undefined, 'engines.node is required');
  expect(
    manifest.publishConfig?.access === 'public' &&
      manifest.publishConfig.provenance === true,
    'publishConfig must be { access: "public", provenance: true }',
  );
  expect(
    manifest.repository?.url === REPOSITORY &&
      manifest.repository.directory === `packages/${directory}`,
    `repository must be ${REPOSITORY} with directory packages/${directory}`,
  );
  expect(
    ownDependencies.every(
      ([name, range]) =>
        name.startsWith(SCOPE) && range.startsWith('workspace:'),
    ),
    'dependencies may only be workspace @axgrade/edge-* packages; frameworks go in peerDependencies',
  );

  if (directory === 'core') {
    expect(ownDependencies.length === 0, 'the core has no dependencies');
    expect(
      manifest.peerDependencies === undefined,
      'the core has no peer dependencies',
    );
  }

  return problems;
}

const packagesDirectory = join(root, 'packages');
const problems = readdirSync(packagesDirectory)
  .filter((directory) =>
    existsSync(join(packagesDirectory, directory, 'package.json')),
  )
  .flatMap((directory) =>
    packageProblems(
      directory,
      JSON.parse(
        readFileSync(
          join(packagesDirectory, directory, 'package.json'),
          'utf8',
        ),
      ),
    ),
  );

if (problems.length > 0) {
  process.stderr.write(`Package policy failed:\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}

process.stdout.write('package policy: ok\n');
