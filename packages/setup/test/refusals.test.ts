import { describe, expect, it } from 'vitest';
import {
  PlanKind,
  planSetup,
  PlanWarning,
  REFUSAL_MESSAGES,
  RefusalReason,
  WARNING_MESSAGES,
} from '../src/index.js';
import {
  type FileContents,
  filesOf,
  HOST,
  middlewareWith,
  nextPackage,
  nextSite,
  planOf,
  reasonOf,
  vercelSite,
} from './support/repositories.js';

const ANSWERS_REASON = 'answers %s';
const VITE_PACKAGE = '{ "type": "module", "devDependencies": { "vite": "8" } }';

function withMiddleware(source: string): FileContents {
  return nextSite({ 'middleware.ts': source });
}

function withNextConfig(source: string): FileContents {
  return nextSite({ 'next.config.mjs': source });
}

function withNext(range: string): FileContents {
  return nextSite({ 'package.json': nextPackage(range) });
}

describe('refusals of the site', () => {
  it.each([
    [RefusalReason.PackageJsonMissing, { 'index.html': '' }],
    [RefusalReason.PackageJsonInvalid, { 'package.json': '{ next: 1 }' }],
    [RefusalReason.FrameworkUnsupported, { 'package.json': '{}' }],
    [
      RefusalReason.FrameworkUnsupported,
      { 'package.json': '{ "dependencies": { "nuxt": "4" } }' },
    ],
  ])(ANSWERS_REASON, (reason, site) => {
    expect(reasonOf(site)).toBe(reason);
  });

  it('refuses a host that is not a bare name', () => {
    const reason = reasonOf(nextSite(), { hosts: [`https://${HOST}/`] });

    expect(reason).toBe(RefusalReason.HostInvalid);
  });

  it('lists the sites of a monorepo instead of choosing, and plans the one named', () => {
    const monorepo = {
      'package.json': '{ "private": true }',
      'apps/docs/package.json': nextPackage(),
      'apps/docs/app/page.tsx': '',
      'apps/shop/package.json': nextPackage(),
      'apps/shop/app/page.tsx': '',
      'packages/ui/package.json':
        '{ "peerDependencies": { "next": "15" }, "devDependencies": { "next": "15" } }',
    };

    const outcome = planSetup({ files: filesOf(monorepo), hosts: [HOST] });
    const plan = planOf(monorepo, { siteRoot: './apps/shop/' });

    expect(outcome).toMatchObject({
      kind: PlanKind.Refused,
      reason: RefusalReason.SiteAmbiguous,
      candidates: ['apps/docs', 'apps/shop'],
    });

    expect(plan.files.map(({ path }) => path)).toEqual([
      'apps/shop/package.json',
      'apps/shop/middleware.js',
    ]);
  });
});

describe('refusals of Next.js', () => {
  it.each([
    [RefusalReason.NextVersionUnsupported, withNext('12.3.7')],
    [RefusalReason.NextVersionUnsupported, withNext('15.2.2')],
    [RefusalReason.NextVersionUnsupported, withNext('17.0.0')],
    [RefusalReason.NextVersionUncertain, withNext('^14.1.0')],
    [RefusalReason.NextVersionUncertain, withNext('latest')],
    [RefusalReason.NextRoutesMissing, { 'package.json': nextPackage() }],
    [
      RefusalReason.NextStaticExport,
      withNextConfig("export default { output: 'export' };"),
    ],
    [
      RefusalReason.NextConfigUnclear,
      withNextConfig('export default { output: process.env.OUTPUT };'),
    ],
    [
      RefusalReason.NextBasePath,
      withNextConfig("const c = {}; c.basePath = '/shop'; export default c;"),
    ],
    [
      RefusalReason.NextPageExtensions,
      withNextConfig("export default { pageExtensions: ['page.ts'] };"),
    ],
  ])(ANSWERS_REASON, (reason, site) => {
    expect(reasonOf(site)).toBe(reason);
  });

  it('accepts a config whose settings do not matter here', () => {
    const site = withNextConfig(
      "export default { output: 'standalone', pageExtensions: ['ts', 'mdx'], webpack: (c) => ({ ...c, output: {} }) };",
    );

    expect(reasonOf(site)).toBeUndefined();
  });
});

describe('refusals of an existing middleware', () => {
  const named = 'export function middleware() {}\n';

  it.each([
    [
      RefusalReason.MiddlewareAmbiguous,
      nextSite({ 'middleware.ts': named, 'middleware.js': named }),
    ],
    [
      RefusalReason.MiddlewareMisplaced,
      nextSite({ 'src/middleware.ts': named }),
    ],
    [RefusalReason.MiddlewareUnreadable, withMiddleware('export function (')],
    [
      RefusalReason.MiddlewareCommonJs,
      withMiddleware('module.exports = () => {};'),
    ],
    [
      RefusalReason.MiddlewareExportUnclear,
      withMiddleware(`${named}export default () => {};`),
    ],
    [
      RefusalReason.MiddlewareExportUnclear,
      withMiddleware('export let middleware = () => {};'),
    ],
    [
      RefusalReason.MiddlewareExportUnclear,
      withMiddleware('function middleware() {}\nexport { middleware };'),
    ],
    [
      RefusalReason.MiddlewareExportUnclear,
      withMiddleware(`import { withAxgrade } from './own';\n${named}`),
    ],
    [
      RefusalReason.MiddlewareReexported,
      withMiddleware("export { auth as middleware } from './auth';"),
    ],
    [
      RefusalReason.MiddlewareReexported,
      withMiddleware("import guard from './guard';\nexport default guard;"),
    ],
    [RefusalReason.MatcherNotLiteral, middlewareWith('PATHS')],
    [RefusalReason.MatcherNotLiteral, middlewareWith('[`/${"a"}`]')],
    [RefusalReason.MatcherTooNarrow, middlewareWith("'/account/:path*'")],
    [RefusalReason.MatcherTooNarrow, middlewareWith("'/((?!apis|trpc).*)'")],
    [
      RefusalReason.MatcherTooNarrow,
      middlewareWith(String.raw`'/((?!.*\\.(?:png|mdx?)$).*)'`),
    ],
    [
      RefusalReason.MatcherTooNarrow,
      middlewareWith("[{ source: '/(.*)', missing: [] }]"),
    ],
  ])(ANSWERS_REASON, (reason, site) => {
    expect(reasonOf(site)).toBe(reason);
  });
});

describe('refusals of a middleware built by a call', () => {
  it('refuses a call that already holds the wrapper', () => {
    const site = withMiddleware(
      "import { withAxgrade } from '@axgrade/edge-next';\nimport { wrap } from 'library';\nexport default wrap(withAxgrade());\n",
    );

    expect(reasonOf(site)).toBe(RefusalReason.MiddlewareExportUnclear);
  });
});

describe('refusals of a file filter', () => {
  it.each([
    [String.raw`.*\\.js`],
    [String.raw`[^?]*\\.(?:css|js)`],
    [String.raw`[^?]*\\.(?:css|m)`],
    [String.raw`.*\\.(?:png|m?dx?)$`],
    [String.raw`.*\\.(?:png|txt)$`],
    [String.raw`.*\\.(?:png|xml)$`],
    [String.raw`.*\\.(?:png|js(?!x))$`],
    [String.raw`.*\\.(?:png|[a-z]+)$`],
    [String.raw`.*\\..*`],
    [String.raw`[\\w-]+\\.\\w+`],
  ])('refuses %s, which may skip a file for agents', (exclusion) => {
    const site = middlewareWith(`'/((?!_next|${exclusion}).*)'`);

    expect(reasonOf(site)).toBe(RefusalReason.MatcherTooNarrow);
  });
});

describe('refusals of a static site', () => {
  it.each([
    [
      RefusalReason.VercelNotConfirmed,
      { 'package.json': VITE_PACKAGE, 'index.html': '' },
    ],
    [RefusalReason.VercelConfigInvalid, vercelSite({ 'vercel.json': '{' })],
    [
      RefusalReason.VercelLegacyBuilds,
      vercelSite({ 'vercel.json': '{ "builds": [] }' }),
    ],
    [
      RefusalReason.VercelPackageNotEsm,
      vercelSite({ 'package.json': '{ "devDependencies": { "vite": "8" } }' }),
    ],
    [
      RefusalReason.VercelMiddlewareExists,
      vercelSite({ 'middleware.js': 'export default () => {};' }),
    ],
    [
      RefusalReason.DependencyConflict,
      vercelSite({
        'package.json':
          '{ "type": "module", "dependencies": { "vite": "8", "@vercel/functions": "^2.0.0" } }',
      }),
    ],
  ])(ANSWERS_REASON, (reason, site) => {
    expect(reasonOf(site)).toBe(reason);
  });
});

describe('security', () => {
  it('explains every warning', () => {
    expect(Object.keys(WARNING_MESSAGES).sort()).toEqual(
      Object.values<string>(PlanWarning).sort(),
    );
  });

  it('never asks for the key in a file, and explains every reason', () => {
    const refusal = planSetup({ files: [], hosts: [HOST] });

    expect(JSON.stringify(refusal)).toContain('never in a file');

    expect(Object.keys(REFUSAL_MESSAGES).sort()).toEqual(
      Object.values<string>(RefusalReason).sort(),
    );
  });
});
