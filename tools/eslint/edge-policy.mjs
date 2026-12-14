// Single source of the repository's lint policy: eslint.config.mjs applies it and
// check-guardrail-fixtures.mjs proves each restriction with passing and failing snippets.
import { builtinModules } from 'node:module';

const BACKEND_IMPORTS = {
  group: ['@libs/*', '@capabilities/*', '@apps/*', '@axgrade/backend*'],
  message:
    'This repository never imports the AxGrade backend (ADR-287 §3); the contract is the pinned JSON Schema in contracts/.',
};

const DEEP_PACKAGE_IMPORTS = {
  group: ['@axgrade/edge-*/*'],
  message:
    'Import another package only through its public entry (`@axgrade/edge-core`), never a deep path.',
};

const CROSS_PACKAGE_RELATIVE_IMPORTS = {
  group: ['**/packages/*', '../../*/src/*', '../../../*/src/*'],
  message:
    'Reach another package through its published name, not a relative path into its sources.',
};

const NODE_BUILTIN_IMPORTS = {
  group: ['node:*', ...builtinModules],
  message:
    'The core runs on the Fetch API only (Request, Response, fetch, WebCrypto); runtime APIs belong to a host package.',
};

const RUNTIME_GLOBALS = [
  'process',
  'Buffer',
  'require',
  'global',
  '__dirname',
  '__filename',
  'setImmediate',
  'caches',
].map((name) => ({
  name,
  message: `\`${name}\` is not part of the Fetch API; reach the runtime through a port the host implements.`,
}));

export function restrictedImports({ runtimeNeutral }) {
  const patterns = [
    BACKEND_IMPORTS,
    DEEP_PACKAGE_IMPORTS,
    CROSS_PACKAGE_RELATIVE_IMPORTS,
  ];

  return {
    'no-restricted-imports': [
      'error',
      {
        patterns: runtimeNeutral
          ? [...patterns, NODE_BUILTIN_IMPORTS]
          : patterns,
      },
    ],
  };
}

export const runtimeNeutralRules = {
  ...restrictedImports({ runtimeNeutral: true }),
  'no-restricted-globals': ['error', ...RUNTIME_GLOBALS],
  'no-restricted-properties': [
    'error',
    {
      property: 'cf',
      message:
        '`request.cf` is Cloudflare-only; the contract is runtime-neutral (ADR-287 §2).',
    },
  ],
};

export const readabilityRules = {
  curly: ['error', 'all'],
  eqeqeq: ['error', 'always'],
  'prefer-const': 'error',
  'no-console': 'error',
  'no-else-return': ['error', { allowElseIf: false }],
  'no-lonely-if': 'error',
  'no-negated-condition': 'error',
  'no-nested-ternary': 'error',
  'no-unneeded-ternary': ['error', { defaultAssignment: false }],
  'max-depth': ['error', 3],
  'max-params': ['error', 2],
  'max-statements': ['error', 10],
  'max-lines': [
    'error',
    { max: 400, skipBlankLines: true, skipComments: true },
  ],
  complexity: ['error', 10],
  'no-await-in-loop': 'error',
  'sonarjs/cognitive-complexity': ['error', 15],
  'sonarjs/no-all-duplicated-branches': 'error',
  'security/detect-non-literal-regexp': 'error',
  'edge/named-object-contracts': 'error',
};

// Code-shape conventions shared with the AxGrade backend (convention-guardrails.mjs).
export const conventionRules = {
  'edge/no-pass-through-private-methods': 'error',
  'edge/blank-line-after-input-destructuring': 'error',
  'edge/no-functions-in-class-files': 'error',
  'edge/no-function-doc-comments': 'error',
  'edge/no-negated-own-predicate': 'error',
  'edge/no-private-step-chains': 'error',
  'edge/no-duplicated-collection-pipelines': 'error',
  'edge/no-fallback-in-guard': 'error',
  'edge/domain-binding-names': 'error',
};

export const importRules = {
  'import-x/no-cycle': ['error', { ignoreExternal: true }],
  'import-x/no-duplicates': 'error',
  'import-x/no-self-import': 'error',
  'import-x/first': 'error',
  'import-x/newline-after-import': 'error',
  'import-x/order': [
    'error',
    {
      groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
      'newlines-between': 'never',
      alphabetize: { order: 'asc', caseInsensitive: true },
    },
  ],
};

export const testRules = {
  'vitest/expect-expect': 'error',
  'vitest/no-disabled-tests': 'error',
  'vitest/no-focused-tests': 'error',
  'vitest/no-identical-title': 'error',
  'vitest/prefer-to-have-length': 'error',
  'vitest/valid-expect': 'error',
  'edge/typed-test-expectations': 'error',
};

export const testRelaxations = {
  'max-statements': 'off',
  'max-lines': 'off',
};

export const telemetryRules = {
  'edge/no-visitor-identity-in-telemetry': 'error',
};
