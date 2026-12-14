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
    { max: 150, skipBlankLines: true, skipComments: true },
  ],
  complexity: ['error', 10],
  'no-await-in-loop': 'error',
  'sonarjs/cognitive-complexity': ['error', 15],
  'sonarjs/no-all-duplicated-branches': 'error',
  'sonarjs/no-duplicated-branches': 'error',
  'sonarjs/no-identical-functions': ['error', 3],
  'sonarjs/no-identical-expressions': 'error',
  'sonarjs/no-duplicate-string': ['error', { threshold: 3 }],
  'security/detect-non-literal-regexp': 'error',
  'edge/named-object-contracts': 'error',
  // Constraint: the boundary readers and portOf are the only places an unknown value is narrowed to an object.
  'edge/no-hand-rolled-narrowing': [
    'error',
    {
      boundaries: [
        'core/src/web/parse-json.ts',
        'conformance/src/wire-readers.ts',
        'conformance/src/server-port.ts',
      ],
    },
  ],
  'no-param-reassign': ['error', { props: true }],
  'max-classes-per-file': ['error', 1],
  '@typescript-eslint/prefer-readonly': 'error',
  '@typescript-eslint/class-methods-use-this': 'error',
  'no-void': 'error',
  '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
  '@typescript-eslint/consistent-type-assertions': [
    'error',
    { assertionStyle: 'never' },
  ],
  'padding-line-between-statements': [
    'error',
    { blankLine: 'always', prev: '*', next: 'return' },
    { blankLine: 'always', prev: ['const', 'let'], next: '*' },
    { blankLine: 'any', prev: ['const', 'let'], next: ['const', 'let'] },
    {
      blankLine: 'always',
      prev: '*',
      next: ['if', 'for', 'while', 'do', 'switch', 'try', 'throw'],
    },
    { blankLine: 'always', prev: 'block-like', next: '*' },
    { blankLine: 'always', prev: 'multiline-expression', next: '*' },
    { blankLine: 'always', prev: '*', next: 'multiline-expression' },
    {
      blankLine: 'always',
      prev: ['multiline-const', 'multiline-let'],
      next: '*',
    },
    {
      blankLine: 'always',
      prev: '*',
      next: ['multiline-const', 'multiline-let'],
    },
  ],
  'lines-between-class-members': [
    'error',
    'always',
    { exceptAfterSingleLine: true },
  ],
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
  'vitest/expect-expect': [
    'error',
    { assertFunctionNames: ['expect', 'expect*'] },
  ],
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

// Protocol values live in contract.ts and tunables in defaults.ts; elsewhere they are imported by name.
export const PROTOCOL_VALUE_FILES = [
  'packages/*/src/contract.ts',
  'packages/*/src/defaults.ts',
  'packages/*/src/enums/*.enum.ts',
];

export const protocolLiteralRules = {
  'no-restricted-syntax': [
    'error',
    {
      selector:
        'CallExpression[callee.property.name=/^(get|set|has|append|delete)$/] > Literal.arguments:first-child',
      message:
        'Name the key (header, cache key part) in contract.ts and import it.',
    },
    {
      selector: "NewExpression[callee.name='Headers'] Property > Literal.key",
      message: 'Name the header in contract.ts and import it.',
    },
    {
      selector: 'Literal[value=/^(text|application|image)\\/[a-z]/]',
      message: 'Name the media type in contract.ts and import it.',
    },
    {
      selector: 'Literal[value=/^\\/[a-z_]/]',
      message: 'Name the path in contract.ts and import it.',
    },
    {
      selector:
        'TemplateLiteral > TemplateElement[value.raw=/^(\\/[a-z_]|Bearer )/]',
      message: 'Name the path or scheme in contract.ts and import it.',
    },
    {
      selector:
        ':not(TSIndexedAccessType) > TSLiteralType > Literal[raw=/^[\'"]/]',
      message:
        'A closed set of string values is a string enum in enums/<name>.enum.ts, not a literal union.',
    },
    {
      selector:
        "BinaryExpression[operator=/^[!=]==$/][left.type!='UnaryExpression'] > Literal[raw=/^['\"]/]",
      message: 'Compare against an enum member or a named constant.',
    },
    {
      selector: 'SwitchCase > Literal.test[raw=/^[\'"]/]',
      message: 'Switch over enum members.',
    },
    {
      selector:
        ':matches(Property > Literal.value, ReturnStatement > Literal, ConditionalExpression > Literal, ArrayExpression > Literal, CallExpression:not([callee.name=/^(describe|it|test)([A-Z]|$)/]) > Literal.arguments, AssignmentPattern > Literal.right)[raw=/^[\'"]/]',
      message:
        'Use an enum member (value sets) or a constant named in contract.ts/defaults.ts (protocol values, tunables).',
    },
  ],
};
