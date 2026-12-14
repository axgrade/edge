#!/usr/bin/env node
// Creates packages/<directory> with the shape every package shares (copy of packages/core),
// so check:packages, typecheck, build and the test projects pick it up without edits.
// Usage: pnpm new:package <directory> "<one-line description>" [--node]
//   --node  the package runs on Node (types: node); default is the Fetch API only (lib WebWorker).
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [directory, description] = process.argv.slice(2);
const runsOnNode = process.argv.includes('--node');

if (!directory || !description || !/^[a-z][a-z0-9-]*$/.test(directory)) {
  process.stderr.write(
    'Usage: pnpm new:package <directory> "<description>" [--node] (directory in kebab-case)\n',
  );
  process.exit(1);
}

const packageDirectory = join(root, 'packages', directory);
const existing = existsSync(packageDirectory)
  ? readdirSync(packageDirectory)
  : [];

if (existing.some((name) => name !== 'README.md')) {
  process.stderr.write(
    `packages/${directory} already has files besides README.md\n`,
  );
  process.exit(1);
}

const manifest = {
  name: `@axgrade/edge-${directory}`,
  version: '0.0.0',
  private: true,
  description,
  license: 'Apache-2.0',
  type: 'module',
  sideEffects: false,
  repository: {
    type: 'git',
    url: 'git+https://github.com/axgrade/edge.git',
    directory: `packages/${directory}`,
  },
  engines: { node: '>=20' },
  exports: {
    '.': {
      '@axgrade/source': './src/index.ts',
      types: './dist/index.d.ts',
      default: './dist/index.js',
    },
  },
  files: ['dist'],
  publishConfig: { access: 'public', provenance: true },
  scripts: {
    build: 'tsc -p tsconfig.build.json',
    typecheck: 'tsc -p tsconfig.json --noEmit',
  },
};
const compilerOptions = runsOnNode
  ? { lib: ['ES2023'], types: ['node'], noEmit: true }
  : { lib: ['ES2023', 'WebWorker'], types: [], noEmit: true };
const files = {
  'package.json': manifest,
  'tsconfig.json': {
    extends: '../../tsconfig.base.json',
    compilerOptions,
    include: ['src', 'test'],
  },
  'tsconfig.build.json': {
    extends: './tsconfig.json',
    compilerOptions: {
      noEmit: false,
      rootDir: 'src',
      outDir: 'dist',
      customConditions: [],
    },
    include: ['src'],
    exclude: ['**/*.test.ts'],
  },
};
const sources = {
  'vitest.config.mts': `import { defineProject } from 'vitest/config';\n\nexport default defineProject({\n  test: {\n    name: '${directory}',\n    include: ['test/**/*.test.ts'],\n  },\n});\n`,
  'src/index.ts': 'export {};\n',
};

mkdirSync(join(packageDirectory, 'src'), { recursive: true });
mkdirSync(join(packageDirectory, 'test'), { recursive: true });

for (const [name, content] of Object.entries(files)) {
  writeFileSync(
    join(packageDirectory, name),
    `${JSON.stringify(content, null, 2)}\n`,
  );
}

for (const [name, content] of Object.entries(sources)) {
  writeFileSync(join(packageDirectory, name), content);
}

process.stdout.write(
  `Created packages/${directory}. Next: pnpm install, write src/ and test/, add a README.md, then pnpm verify.\n`,
);
