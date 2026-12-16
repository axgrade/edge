import eslint from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import prettierConfig from 'eslint-config-prettier';
import { importX } from 'eslint-plugin-import-x';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import edgeGuardrails from './tools/eslint/edge-guardrails.mjs';
import {
  conventionRules,
  importRules,
  PROTOCOL_VALUE_FILES,
  protocolLiteralRules,
  readabilityRules,
  restrictedImports,
  runtimeNeutralRules,
  telemetryRules,
  testRelaxations,
  testRules,
} from './tools/eslint/edge-policy.mjs';

const PACKAGE_SOURCES = 'packages/*/src/**/*.ts';
const PACKAGE_TESTS = 'packages/*/test/**/*.ts';

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/vendor/**',
    ],
  },
  eslint.configs.recommended,
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.ts', '**/*.mts'],
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['packages/*/vitest.config.mts'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
    },
  },
  {
    files: [PACKAGE_SOURCES, PACKAGE_TESTS],
    plugins: { edge: edgeGuardrails, 'import-x': importX, security, sonarjs },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      ...readabilityRules,
      ...conventionRules,
      ...importRules,
      ...restrictedImports({ runtimeNeutral: false }),
    },
  },
  {
    files: ['packages/core/src/**/*.ts'],
    rules: runtimeNeutralRules,
  },
  {
    files: [PACKAGE_SOURCES],
    ignores: PROTOCOL_VALUE_FILES,
    rules: protocolLiteralRules,
  },
  {
    files: ['packages/*/src/**/telemetry/**/*.ts'],
    rules: telemetryRules,
  },
  {
    files: [PACKAGE_TESTS],
    plugins: { vitest },
    rules: { ...testRules, ...testRelaxations },
  },
  {
    files: ['**/*.mjs', '**/*.cjs', '**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  prettierConfig,
);
