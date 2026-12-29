import {
  INDEX_HTML,
  MIDDLEWARE,
  NEXT_CONFIG_FILES,
  NEXT_EXTENSIONS,
  PACKAGE_JSON,
  PATH_SEPARATOR,
  PROXY,
  ROUTE_DIRECTORIES,
  SOURCE_DIRECTORY,
  TSCONFIG,
  VERCEL_JSON,
  VERCEL_MIDDLEWARE_FILES,
} from './contract.js';
import {
  directoryOf,
  fileNameOf,
  isInstalledCode,
  pathIn,
} from './site-path.js';

const MIDDLEWARE_NAMES = [MIDDLEWARE, PROXY].flatMap((name) =>
  NEXT_EXTENSIONS.map((extension) => `${name}.${extension}`),
);

const SITE_FILES: ReadonlySet<string> = new Set([
  PACKAGE_JSON,
  TSCONFIG,
  VERCEL_JSON,
  INDEX_HTML,
  ...NEXT_CONFIG_FILES,
  ...VERCEL_MIDDLEWARE_FILES,
  ...MIDDLEWARE_NAMES,
  ...MIDDLEWARE_NAMES.map((name) => pathIn(SOURCE_DIRECTORY, name)),
]);

export function listNeededFiles(tree: readonly string[]): string[] {
  const own = tree.filter((path) => !isInstalledCode(path));

  const roots = new Set(
    own.filter((path) => fileNameOf(path) === PACKAGE_JSON).map(directoryOf),
  );

  const routeFiles = new Map<string, string>();

  for (const path of own) {
    const directory = routeDirectoryOf(path, roots);

    if (directory !== undefined && !routeFiles.has(directory)) {
      routeFiles.set(directory, path);
    }
  }

  const markers = new Set(routeFiles.values());

  return own.filter((path) => markers.has(path) || isSiteFile(path, roots));
}

function isSiteFile(path: string, roots: ReadonlySet<string>): boolean {
  const directory = directoryOf(path);
  const name = fileNameOf(path);

  return (
    (roots.has(directory) && SITE_FILES.has(name)) ||
    (fileNameOf(directory) === SOURCE_DIRECTORY &&
      roots.has(directoryOf(directory)) &&
      SITE_FILES.has(pathIn(SOURCE_DIRECTORY, name)))
  );
}

// Constraint: one source file per app or pages directory proves that it exists; its content is never used.
const ROUTE_FILE = /\.(?:[jt]sx?|mdx?)$/;

function routeDirectoryOf(
  path: string,
  roots: ReadonlySet<string>,
): string | undefined {
  const segments = path.split(PATH_SEPARATOR).slice(0, -1);

  if (!ROUTE_FILE.test(path)) {
    return undefined;
  }

  return segments
    .map((_, index) => segments.slice(0, index + 1).join(PATH_SEPARATOR))
    .find((directory) => {
      const parent = directoryOf(directory);
      const isSource = fileNameOf(parent) === SOURCE_DIRECTORY;

      return (
        ROUTE_DIRECTORIES.includes(fileNameOf(directory)) &&
        (roots.has(parent) || (isSource && roots.has(directoryOf(parent))))
      );
    });
}
