// Proves every repository guardrail with snippets that must pass and snippets that must fail.
// A new rule or restriction in edge-policy.mjs or edge-guardrails.mjs lands with its fixtures here.
import assert from 'node:assert/strict';
import parser from '@typescript-eslint/parser';
import vitest from '@vitest/eslint-plugin';
import { Linter } from 'eslint';
import { importX } from 'eslint-plugin-import-x';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import edgeGuardrails from './edge-guardrails.mjs';
import {
  conventionRules,
  importRules,
  readabilityRules,
  restrictedImports,
  runtimeNeutralRules,
  telemetryRules,
  testRules,
} from './edge-policy.mjs';

const fixture = (name, rules, source, failures = 0) => ({
  name,
  rules,
  source,
  failures,
});
const only = (rules, ...names) =>
  Object.fromEntries(names.map((name) => [name, rules[name]]));

const hostImports = restrictedImports({ runtimeNeutral: false });
const contracts = only(readabilityRules, 'edge/named-object-contracts');
const params = only(readabilityRules, 'max-params');
const rule = (rules, name) => only(rules, name);
const TEST_FILE = 'fixture.test.ts';
const narrowing = only(readabilityRules, 'edge/no-hand-rolled-narrowing');

const fixtures = [
  fixture(
    'an unknown value is not narrowed with a negative typeof/null chain',
    narrowing,
    "function read(batch: unknown) { if (typeof batch !== 'object' || batch === null) { throw new Error('no'); } return batch; }",
    1,
  ),
  fixture(
    'an unknown value is not narrowed with a positive typeof/null chain, in either order',
    narrowing,
    "const a = (x: unknown) => typeof x === 'object' && x !== null && 'events' in x; const b = (y: unknown) => y !== null && typeof y === 'object';",
    2,
  ),
  fixture(
    'a primitive typeof check and a lone null check are not narrowing chains',
    narrowing,
    "const text = (x: unknown) => (typeof x === 'string' ? x : undefined); const isNone = (y: unknown) => y === null || y === undefined;",
  ),
  fixture(
    'checks on two different values are not a narrowing chain',
    narrowing,
    "const both = (x: unknown, y: unknown) => typeof x === 'object' && y !== null;",
  ),
  {
    ...fixture(
      'the parse-json boundary may narrow an unknown value',
      narrowing,
      "export const isObject = (x: unknown) => typeof x === 'object' && x !== null;",
    ),
    filename: 'packages/core/src/web/parse-json.ts',
  },
  {
    ...fixture(
      'the conformance wire readers may narrow an unknown value',
      narrowing,
      "export const isObject = (x: unknown) => typeof x !== 'object' || x === null;",
    ),
    filename: 'packages/conformance/src/wire-readers.ts',
  },
  {
    ...fixture(
      'a file elsewhere named like a boundary is not exempt',
      narrowing,
      "export const isObject = (x: unknown) => typeof x !== 'object' || x === null;",
    ),
    filename: 'packages/node/src/parse-json.ts',
    failures: 1,
  },
  {
    ...fixture(
      'the portOf helper may narrow a server address',
      narrowing,
      "export const hasPort = (address: unknown) => typeof address !== 'object' || address === null;",
    ),
    filename: 'packages/conformance/src/server-port.ts',
  },
  fixture(
    'core may not import a Node builtin',
    runtimeNeutralRules,
    "import { createHash } from 'node:crypto';",
    1,
  ),
  fixture(
    'core may not import a bare Node builtin',
    runtimeNeutralRules,
    "import { readFile } from 'fs';",
    1,
  ),
  fixture(
    'core may not read process or Buffer',
    runtimeNeutralRules,
    'const region = process.env.REGION; const bytes = Buffer.from(region);',
    2,
  ),
  fixture(
    'core may not use the Cloudflare cache or request.cf',
    runtimeNeutralRules,
    'async function cached(request: Request) { await caches.open(String(request.cf)); }',
    2,
  ),
  fixture(
    'core may use the Fetch API and WebCrypto',
    runtimeNeutralRules,
    'async function digest(request: Request) { const body = await request.arrayBuffer(); return crypto.subtle.digest("SHA-256", body); }',
  ),
  fixture(
    'a host may import a Node builtin',
    hostImports,
    "import { IncomingMessage } from 'node:http';",
  ),
  fixture(
    'no package imports the backend',
    hostImports,
    "import { Either } from '@libs/kernel';",
    1,
  ),
  fixture(
    'a host imports the core through its public entry',
    hostImports,
    "import { isSupportedContractVersion } from '@axgrade/edge-core';",
  ),
  fixture(
    'a host may not deep-import the core',
    hostImports,
    "import { isSupportedContractVersion } from '@axgrade/edge-core/src/contract-version.js';",
    1,
  ),
  fixture(
    'a host may not reach into another package by relative path',
    hostImports,
    "import { isSupportedContractVersion } from '../../core/src/index.js';",
    1,
  ),
  fixture(
    'inline object types are named',
    contracts,
    'function toKey(input: { host: string; path: string }): string { return input.host + input.path; }',
    1,
  ),
  fixture(
    'inline object types in casts are named',
    contracts,
    'const manifest = JSON.parse("{}") as { ttlSeconds: number };',
    1,
  ),
  fixture(
    'a named type alias is the contract',
    contracts,
    'type CacheKeyInput = { host: string; path: string }; function toKey(input: CacheKeyInput): string { return input.host + input.path; }',
  ),
  fixture(
    'more than two parameters become one named input',
    params,
    'function cacheKey(host: string, path: string, generation: string) { return host + path + generation; }',
    1,
  ),
  fixture(
    'telemetry may not read the User-Agent or client IP',
    telemetryRules,
    'function visit(request: Request) { return [request.headers.get("User-Agent"), request.headers.get("x-forwarded-for")]; }',
    2,
  ),
  fixture(
    'telemetry may not read cookies or credentials',
    telemetryRules,
    'function visit(headers: Headers) { return headers.has("cookie") || headers.get("authorization"); }',
    2,
  ),
  fixture(
    'telemetry reads the negotiated format',
    telemetryRules,
    'function visit(request: Request) { return request.headers.get("accept"); }',
  ),
  fixture(
    'a private method that only forwards to a dependency is inlined',
    rule(conventionRules, 'edge/no-pass-through-private-methods'),
    'class Gateway { constructor(private readonly client: Client) {} private fetch(url: string) { return this.client.fetch(url); } }',
    1,
  ),
  fixture(
    'a private method that transforms before calling a dependency stays',
    rule(conventionRules, 'edge/no-pass-through-private-methods'),
    'class Gateway { constructor(private readonly client: Client) {} private fetch(url: string) { return this.client.fetch(url.trim()); } }',
  ),
  fixture(
    'parameter destructuring opens its own phase',
    rule(conventionRules, 'edge/blank-line-after-input-destructuring'),
    'function key(input: KeyInput) {\n  const { host, path } = input;\n  return host + path;\n}',
    1,
  ),
  fixture(
    'parameter destructuring followed by a blank line',
    rule(conventionRules, 'edge/blank-line-after-input-destructuring'),
    'function key(input: KeyInput) {\n  const { host, path } = input;\n\n  return host + path;\n}',
  ),
  fixture(
    'a class file holds no module functions',
    rule(conventionRules, 'edge/no-functions-in-class-files'),
    'export class Cache {} export function cacheKey(host: string) { return host; } const normalize = (host: string) => host;',
    2,
  ),
  fixture(
    'a module of functions has no class',
    rule(conventionRules, 'edge/no-functions-in-class-files'),
    'export function cacheKey(host: string) { return host; }',
  ),
  fixture(
    'functions are not documented by comments',
    rule(conventionRules, 'edge/no-function-doc-comments'),
    '/** Builds the cache key. */\nexport function cacheKey(host: string) { return host; }\nclass Cache {\n  // Reads the entry.\n  read() { return 1; }\n}',
    2,
  ),
  fixture(
    'a constraint comment on a constant is allowed',
    rule(conventionRules, 'edge/no-function-doc-comments'),
    '// Constraint: ADR-287 §2 — unknown majors pass through.\nexport const SUPPORTED_MAJOR = 1;',
  ),
  fixture(
    'a guard does not negate its own predicate',
    rule(conventionRules, 'edge/no-negated-own-predicate'),
    'class Router { route(path: string) { if (!this.isServed(path)) { return null; } return path; } isServed(path: string) { return path !== ""; } }',
    1,
  ),
  fixture(
    'a guard reads a predicate named for its condition',
    rule(conventionRules, 'edge/no-negated-own-predicate'),
    'class Router { route(path: string) { if (this.isPassThrough(path)) { return null; } return path; } isPassThrough(path: string) { return path === ""; } }',
  ),
  fixture(
    'a private step does not hand its whole input to the next step',
    rule(conventionRules, 'edge/no-private-step-chains'),
    'class Flow { run(input: FlowInput) { return this.load(input); } private load(input: FlowInput) { return this.render({ ...input, loaded: true }); } private render(input: FlowInput) { return input; } }',
    1,
  ),
  fixture(
    'the public method calls each step',
    rule(conventionRules, 'edge/no-private-step-chains'),
    'class Flow { run(input: FlowInput) { const loaded = this.load(input); return this.render(loaded); } private load(input: FlowInput) { return input.path; } private render(path: string) { return path; } }',
  ),
  fixture(
    'a collection pipeline is not repeated with another receiver',
    rule(conventionRules, 'edge/no-duplicated-collection-pipelines'),
    'const a = routes.filter((route) => route.served).map((route) => route.path); const b = pages.filter((route) => route.served).map((route) => route.path);',
    1,
  ),
  fixture(
    'a guard does not inline a nullish fallback',
    rule(conventionRules, 'edge/no-fallback-in-guard'),
    'function fresh(entry: Entry) { if ((entry.maxAge ?? 0) > 60) { return true; } return false; }',
    1,
  ),
  fixture(
    'a guard reads a named fallback',
    rule(conventionRules, 'edge/no-fallback-in-guard'),
    'function fresh(entry: Entry) { const maxAge = entry.maxAge ?? NO_MAX_AGE; if (maxAge > 60) { return true; } return false; }',
  ),
  fixture(
    'bindings are not placeholder names',
    rule(conventionRules, 'edge/domain-binding-names'),
    'function parse(data: string) { const result = JSON.parse(data); return result; }',
    2,
  ),
  fixture(
    'bindings name the concept',
    rule(conventionRules, 'edge/domain-binding-names'),
    'function parse(body: string) { const manifest = JSON.parse(body); return manifest; }',
  ),
  fixture(
    'imports are grouped and sorted, each module once',
    only(importRules, 'import-x/order', 'import-x/no-duplicates'),
    "import { b } from './b.js';\nimport { a } from 'node:path';\nimport { c } from './b.js';",
    3,
  ),
  fixture(
    'sorted imports',
    only(importRules, 'import-x/order', 'import-x/no-duplicates'),
    "import { a } from 'node:path';\nimport { b, c } from './b.js';",
  ),
  fixture(
    'no await inside a loop',
    rule(readabilityRules, 'no-await-in-loop'),
    'async function warm(urls: string[]) { for (const url of urls) { await fetch(url); } }',
    1,
  ),
  fixture(
    'regular expressions are literals',
    rule(readabilityRules, 'security/detect-non-literal-regexp'),
    'function matcher(pattern: string) { return new RegExp(pattern); }',
    1,
  ),
  fixture(
    'branches of a conditional are not all identical',
    rule(readabilityRules, 'sonarjs/no-all-duplicated-branches'),
    'function ttl(hit: boolean) { if (hit) { return 60; } else { return 60; } }',
    1,
  ),
  {
    ...fixture(
      'tests type expected literals with the production contract',
      rule(testRules, 'edge/typed-test-expectations'),
      'expect(decide(request)).toEqual({ action: "serve" });',
      1,
    ),
    filename: TEST_FILE,
  },
  {
    ...fixture(
      'a typed expectation names its contract',
      rule(testRules, 'edge/typed-test-expectations'),
      'expect(decide(request)).toEqual({ action: "serve" } satisfies EdgeDecision);',
    ),
    filename: TEST_FILE,
  },
  {
    ...fixture(
      'tests are neither skipped nor focused',
      only(testRules, 'vitest/no-disabled-tests', 'vitest/no-focused-tests'),
      'it.skip("serves markdown", () => { expect(1).toBe(1); }); it.only("passes through", () => { expect(1).toBe(1); });',
      2,
    ),
    filename: TEST_FILE,
  },
  {
    ...fixture(
      'every test asserts',
      rule(testRules, 'vitest/expect-expect'),
      'it("serves markdown", () => { decide(request); });',
      1,
    ),
    filename: TEST_FILE,
  },
];

const linter = new Linter({ configType: 'flat' });
const failures = [];

for (const {
  name,
  rules,
  source,
  failures: expected,
  filename = 'fixture.ts',
} of fixtures) {
  const messages = linter.verify(
    source,
    [
      {
        files: ['**/*.ts'],
        languageOptions: { parser },
        plugins: {
          edge: edgeGuardrails,
          'import-x': importX,
          security,
          sonarjs,
          vitest,
        },
        rules,
      },
    ],
    { filename },
  );
  const parseErrors = messages.filter(({ fatal }) => fatal);

  try {
    assert.deepEqual(parseErrors, [], `${name}: fixture does not parse`);
    assert.equal(
      messages.length,
      expected,
      `${name}: expected ${String(expected)} problem(s), got ${String(messages.length)}: ${messages.map(({ message }) => message).join(' | ')}`,
    );
  } catch (error) {
    failures.push(error.message);
  }
}

if (failures.length > 0) {
  process.stderr.write(
    `Guardrail fixtures failed:\n  ${failures.join('\n  ')}\n`,
  );
  process.exit(1);
}

process.stdout.write(`guardrail fixtures: ${String(fixtures.length)} passed\n`);
