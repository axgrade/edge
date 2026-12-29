import { describe, expect, it } from 'vitest';
import { NEXT_HOST } from '../src/contract.js';
import {
  type AddedDependency,
  FileChangeKind,
  type RequiredVariable,
  SetupRuntime,
} from '../src/index.js';
import {
  afterApplying,
  contentIn,
  HOST,
  nextPackage,
  nextSite,
  planOf,
} from './support/repositories.js';

const MIDDLEWARE = 'middleware.ts';
const PACKAGE_JSON = 'package.json';
const WRAPPED = `export default withAxgrade(middleware, { hosts: ['${HOST}'] });`;

describe('a Next.js site without middleware', () => {
  it('gets the middleware file, the dependency and the variable to set', () => {
    const plan = planOf(nextSite());

    expect(plan.runtime).toBe(SetupRuntime.Next);

    expect(plan.files.map(({ path, change }) => [path, change])).toEqual([
      [PACKAGE_JSON, FileChangeKind.Updated],
      [MIDDLEWARE, FileChangeKind.Created],
    ]);

    expect(plan.dependencies).toEqual([
      { name: NEXT_HOST.name, range: NEXT_HOST.range },
    ] satisfies AddedDependency[]);

    expect(plan.variables).toEqual([
      { name: 'AXGRADE_EDGE_KEY', isSecret: true },
    ] satisfies RequiredVariable[]);
  });

  it('writes the matcher that the edge-next README recommends', () => {
    const plan = planOf(nextSite());

    expect(contentIn(plan, MIDDLEWARE))
      .toBe(String.raw`import { withAxgrade } from '@axgrade/edge-next';

export default withAxgrade(undefined, { hosts: ['shop.example'] });

export const config = {
  matcher: [
    '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)',
    '/llms.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/mcp',
    '/.well-known/:path*',
  ],
};
`);
  });

  it.each([
    ['13.5.9', MIDDLEWARE],
    ['^14.2.25', MIDDLEWARE],
    ['~15.5.0', MIDDLEWARE],
    ['>=15.2.3 <17', MIDDLEWARE],
    ['^16.0.0', 'proxy.ts'],
    ['16', 'proxy.ts'],
  ])('for next %s creates %s', (range, path) => {
    const plan = planOf(nextSite({ [PACKAGE_JSON]: nextPackage(range) }));

    expect(contentIn(plan, path)).toContain('withAxgrade(undefined');
  });

  it('puts the file next to the routes, in JavaScript when there is no tsconfig', () => {
    const plan = planOf({
      [PACKAGE_JSON]: nextPackage(),
      'src/pages/index.js': '',
    });

    expect(contentIn(plan, 'src/middleware.js')).toContain('withAxgrade');
  });
});

describe('a Next.js site with middleware', () => {
  it('wraps a named function and keeps every other byte', () => {
    const source = `// Guards the account.
import { NextResponse } from 'next/server'; // server

export async function middleware(request: Request) {
  return NextResponse.next();
}
`;

    const plan = planOf(nextSite({ [MIDDLEWARE]: source }));

    expect(contentIn(plan, MIDDLEWARE)).toBe(`// Guards the account.
import { NextResponse } from 'next/server'; // server
import { withAxgrade } from '@axgrade/edge-next';

async function middleware(request: Request) {
  return NextResponse.next();
}

${WRAPPED}
`);
  });

  it.each([
    [
      'a default named function',
      'export default function middleware() {}\n',
      `function middleware() {}\n\n${WRAPPED}\n`,
    ],
    [
      'a constant arrow',
      'export const middleware = () => {};\n',
      `const middleware = () => {};\n\n${WRAPPED}\n`,
    ],
    [
      'a constant exported as default',
      'const guard = () => {};\nexport default guard;\n',
      `const guard = () => {};\nexport default withAxgrade(guard, { hosts: ['${HOST}'] });\n`,
    ],
    [
      'an anonymous function',
      'export default function () {}\n',
      `export default withAxgrade(function () {}, { hosts: ['${HOST}'] });\n`,
    ],
  ])('wraps %s', (_, ...[source, expected]) => {
    const plan = planOf(nextSite({ [MIDDLEWARE]: source }));

    expect(contentIn(plan, MIDDLEWARE)).toBe(
      `import { withAxgrade } from '@axgrade/edge-next';\n\n${expected}`,
    );
  });

  it('keeps Windows line breaks, double quotes and the absence of semicolons', () => {
    const source =
      'import { NextResponse } from "next/server"\r\n\r\nexport function middleware() {\r\n  return NextResponse.next()\r\n}\r\n';

    const plan = planOf(nextSite({ 'middleware.js': source }));

    expect(contentIn(plan, 'middleware.js')).toBe(
      `import { NextResponse } from "next/server"\r\nimport { withAxgrade } from "@axgrade/edge-next"\r\n\r\nfunction middleware() {\r\n  return NextResponse.next()\r\n}\r\n\r\nexport default withAxgrade(middleware, { hosts: ["${HOST}"] })\r\n`,
    );
  });

  it('wraps a proxy file, and a middleware file that Next.js 16 still runs', () => {
    const site = { [PACKAGE_JSON]: nextPackage('16.5.3') };

    const proxy = planOf(
      nextSite({ ...site, 'proxy.ts': 'export function proxy() {}\n' }),
    );

    const middleware = planOf(
      nextSite({ ...site, [MIDDLEWARE]: 'export function middleware() {}\n' }),
    );

    expect(contentIn(proxy, 'proxy.ts')).toContain('withAxgrade(proxy');
    expect(contentIn(middleware, MIDDLEWARE)).toContain(WRAPPED);
    expect(contentIn(middleware, 'proxy.ts')).toBeUndefined();
  });

  it.each([
    ["'/:path*'"],
    ["['/((?!api/|_next/static|_next/image|favicon.ico).*)', '/account']"],
    [String.raw`['/((?!_next|.*\\.(?:svg|png|jpe?g)$).*)']`],
    ["['/(.*)', { source: '/x', has: [] }] as const"],
  ])('accepts the matcher %s, which already covers the site', (matcher) => {
    const source = `export function middleware() {}\nexport const config = { matcher: ${matcher} };\n`;

    const plan = planOf(nextSite({ [MIDDLEWARE]: source }));

    expect(contentIn(plan, MIDDLEWARE)).toContain(WRAPPED);
  });
});

describe(PACKAGE_JSON, () => {
  it('gets one line in order and keeps its own format', () => {
    const plan = planOf(nextSite());

    expect(contentIn(plan, PACKAGE_JSON)).toBe(
      nextPackage().replace(
        '    "next"',
        `    "${NEXT_HOST.name}": "${NEXT_HOST.range}",\n    "next"`,
      ),
    );
  });
});

describe('a repository that is already installed', () => {
  it.each([
    ['a new file', nextSite()],
    [
      'a wrapped file',
      nextSite({ [MIDDLEWARE]: 'export function middleware() {}\n' }),
    ],
  ])('does not change after %s', (_, site) => {
    const installed = afterApplying(site, planOf(site));

    const again = planOf(installed);

    expect(again.files).toEqual([]);
    expect(again.dependencies).toEqual([]);
  });
});
