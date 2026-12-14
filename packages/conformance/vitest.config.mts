import { defineProject } from 'vitest/config';

export default defineProject({
  // Constraint: tests load workspace packages from source; verify runs them before the build.
  ssr: { resolve: { conditions: ['@axgrade/source'] } },
  test: {
    name: 'conformance',
    include: ['test/**/*.test.ts'],
  },
});
