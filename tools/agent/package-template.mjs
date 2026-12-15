// The config files `pnpm new:package` writes, shared with integrity so their exact output needs no human approval.
export function generatedConfigs(directory, runsOnNode) {
  const compilerOptions = runsOnNode
    ? { lib: ['ES2023'], types: ['node'], noEmit: true }
    : { lib: ['ES2023', 'WebWorker'], types: [], noEmit: true };

  return {
    'tsconfig.json': `${JSON.stringify(
      {
        extends: '../../tsconfig.base.json',
        compilerOptions,
        include: ['src', 'test'],
      },
      null,
      2,
    )}\n`,
    'tsconfig.build.json': `${JSON.stringify(
      {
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
      null,
      2,
    )}\n`,
    'vitest.config.mts': `import { defineProject } from 'vitest/config';\n\nexport default defineProject({\n  test: {\n    name: '${directory}',\n    include: ['test/**/*.test.ts'],\n  },\n});\n`,
  };
}
