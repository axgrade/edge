import { type ParserPlugin } from '@babel/parser';

// Constraint: the variable every host reads its edge key from; the plan names it and never carries a value.
export const EDGE_KEY_VARIABLE = 'AXGRADE_EDGE_KEY';

// Constraint: the build replaces each 0.0.0 with the version of that package in this repository (tools/build/stamp-setup.mjs).
export const NEXT_HOST = {
  name: '@axgrade/edge-next',
  range: '^0.0.0-next',
  wrapper: 'withAxgrade',
} as const;
export const VERCEL_HOST = {
  name: '@axgrade/edge-vercel',
  range: '^0.0.0-vercel',
  factory: 'createVercelMiddleware',
} as const;

// Constraint: the peer dependency of @axgrade/edge-vercel, and the range added when the site lacks it.
export const VERCEL_FUNCTIONS = {
  name: '@vercel/functions',
  range: '^4.0.0',
  accepted: '^3.0.0 || ^4.0.0',
} as const;

// Constraint: the peer range of @axgrade/edge-next, closed below the first major nobody has tested.
export const NEXT_PACKAGE = 'next';
export const NEXT_SUPPORTED = '^13.5.9 || ^14.2.25 || >=15.2.3 <17.0.0-0';
// Constraint: Next.js 16 renamed middleware to proxy and still runs a middleware file; earlier majors ignore proxy.
export const NEXT_WITH_PROXY = '>=16.0.0 <17.0.0-0';
export const MIDDLEWARE = 'middleware';
export const PROXY = 'proxy';
export const DEFAULT_EXPORT = 'default';
export const CONFIG_EXPORT = 'config';
export const MATCHER_SETTING = 'matcher';

export const PACKAGE_JSON = 'package.json';
export const TSCONFIG = 'tsconfig.json';
export const VERCEL_JSON = 'vercel.json';
export const INDEX_HTML = 'index.html';
// Constraint: the name git gives to a file that does not exist, on Windows too.
export const NO_FILE = '/dev/null';
export const NODE_MODULES = 'node_modules';
export const SOURCE_DIRECTORY = 'src';
export const ROUTE_DIRECTORIES: readonly string[] = ['app', 'pages'];
export const NEXT_CONFIG_FILES = [
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'next.config.mts',
];
export const NEXT_EXTENSIONS = ['ts', 'tsx', 'js', 'jsx'];
export const VERCEL_MIDDLEWARE_FILES = [
  'middleware.ts',
  'middleware.js',
  'middleware.mts',
  'middleware.mjs',
  'middleware.cts',
  'middleware.cjs',
];
export const NEW_MIDDLEWARE_FILE = 'middleware.ts';
export const TYPESCRIPT_EXTENSION = 'ts';
export const JAVASCRIPT_EXTENSION = 'js';

export const STATIC_EXPORT = 'export';
export const VERCEL_BUILDS_SETTING = 'builds';
export const VERCEL_SCOPE = '@vercel/';
export const ESM_PACKAGE = 'module';

export const VITE = 'vite';
export const STATIC_BUILDERS = [
  'react-scripts',
  'gatsby',
  '@docusaurus/core',
  '@11ty/eleventy',
  '@vue/cli-service',
];
// Constraint: these own the site's routing or server, so a middleware file at the root is not theirs to run.
export const OTHER_SITE_FRAMEWORKS = [
  'nuxt',
  'astro',
  '@sveltejs/kit',
  '@remix-run/react',
  '@react-router/dev',
  '@solidjs/start',
  '@tanstack/react-start',
  '@builder.io/qwik-city',
  '@analogjs/platform',
  '@angular/core',
  '@shopify/hydrogen',
  'vike',
];
export const SERVER_PACKAGES = [
  'express',
  'fastify',
  'koa',
  'hono',
  '@nestjs/core',
];

// Constraint: the recommended matcher of packages/next/README.md; both platforms read it statically, so it is copied into the file.
export const PAGE_MATCHER = '/((?!_next/|api/|.*\\.(?!md$)[^/]+$).*)';
export const FILE_MATCHERS = [
  '/llms.txt',
  '/openapi.json',
  '/robots.txt',
  '/sitemap.xml',
  '/mcp',
  '/.well-known/:path*',
];
export const WHOLE_SITE_MATCHERS: ReadonlySet<string> = new Set([
  '/:path*',
  '/(.*)',
]);
export const EXCLUSION_OPENING = '/((?!';
export const EXCLUSION_CLOSING = ').*)';
// Constraint: what the recommended matcher skips too, or a path the framework or platform reserves.
export const HARMLESS_EXCLUSIONS: ReadonlySet<string> = new Set([
  '_next',
  '_next/',
  '_next/static',
  '_next/static/',
  '_next/image',
  '_next/image/',
  '_next/data',
  '_next/data/',
  '_vercel',
  '_vercel/',
  'api/',
  'favicon.ico',
  'favicon\\.ico',
]);
export const DOTTED_FILE_EXCLUSION = '.*\\.(?!md$)[^/]+$';
// Constraint: `api` without a slash also skips pages such as /api-docs; the plan accepts it with a warning.
export const API_EXCLUSION = 'api';
// Constraint: what follows a dot in the paths AxGrade answers; the last one is the /.well-known/ directory.
export const AFTER_DOT_TEXTS = ['md', 'txt', 'json', 'xml', 'well-known'];
// Constraint: the filter of the Clerk docs spells .js this way, so .json still reaches the middleware.
export const SCRIPT_NOT_JSON = 'js(?!on)';

const JAVASCRIPT_PLUGINS: ParserPlugin[] = ['jsx'];
const TYPESCRIPT_PLUGINS: ParserPlugin[] = ['typescript'];

// Constraint: a .ts file may hold <T>value casts, which the jsx plugin rejects.
export const PARSER_PLUGINS: ReadonlyMap<string, ParserPlugin[]> = new Map([
  ['js', JAVASCRIPT_PLUGINS],
  ['jsx', JAVASCRIPT_PLUGINS],
  ['mjs', JAVASCRIPT_PLUGINS],
  ['cjs', JAVASCRIPT_PLUGINS],
  ['ts', TYPESCRIPT_PLUGINS],
  ['mts', TYPESCRIPT_PLUGINS],
  ['cts', TYPESCRIPT_PLUGINS],
  ['tsx', [...TYPESCRIPT_PLUGINS, ...JAVASCRIPT_PLUGINS]],
]);
export const CONSTANT = 'const';
export const SINGLE_QUOTE = "'";
export const DOUBLE_QUOTE = '"';

export const EMPTY = '';
export const PATH_SEPARATOR = '/';
export const CURRENT_DIRECTORY = '.';
export const EXTENSION_SEPARATOR = '.';
export const LINE_FEED = '\n';
export const CARRIAGE_RETURN = '\r';
export const WINDOWS_LINE_BREAK = '\r\n';
export const BACKSLASH = '\\';
export const STATEMENT_END = ';';
export const LIST_SEPARATOR = ', ';
// Constraint: the matcher syntax of both platforms.
export const ALTERNATIVE = '|';
export const GROUP_OPENING = '(';
export const GROUP_CLOSING = ')';
