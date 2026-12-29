import {
  JAVASCRIPT_EXTENSION,
  MIDDLEWARE,
  NEXT_EXTENSIONS,
  PROXY,
  ROUTE_DIRECTORIES,
  SOURCE_DIRECTORY,
  TSCONFIG,
  TYPESCRIPT_EXTENSION,
} from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { type NextConvention } from './next-version.js';
import { type Repository } from './repository.js';
import { directoryOf, fileNameOf, pathIn } from './site-path.js';

export interface MiddlewarePlace {
  path: string;
  exportName: string;
}

export interface PlaceInput {
  repository: Repository;
  root: string;
  convention: NextConvention;
}

export function middlewarePlaceOf({
  repository,
  root,
  convention,
}: PlaceInput): MiddlewarePlace | RefusalReason {
  const directory = routesParentOf(repository, root);

  if (directory === undefined) {
    return RefusalReason.NextRoutesMissing;
  }

  const existing = [root, pathIn(root, SOURCE_DIRECTORY)].flatMap((parent) =>
    repository.existing(parent, fileNamesOf(convention)),
  );

  const [path] = existing;

  if (path === undefined) {
    return {
      path: newPathIn({ repository, root, convention }, directory),
      exportName: convention.newFileName,
    };
  }

  return existing.length > 1
    ? RefusalReason.MiddlewareAmbiguous
    : existingPlaceAt(path, { directory, convention });
}

interface ExpectedPlace {
  directory: string;
  convention: NextConvention;
}

function existingPlaceAt(
  path: string,
  { directory, convention }: ExpectedPlace,
): MiddlewarePlace | RefusalReason {
  if (directoryOf(path) !== directory) {
    return RefusalReason.MiddlewareMisplaced;
  }

  const exportName = fileNameOf(path).startsWith(PROXY) ? PROXY : MIDDLEWARE;

  // Constraint: Next.js 15 ignores a proxy file, so in a range that also allows it the file may never run.
  return exportName === PROXY && convention.newFileName === MIDDLEWARE
    ? RefusalReason.NextVersionUncertain
    : { path, exportName };
}

function routesParentOf(
  repository: Repository,
  root: string,
): string | undefined {
  // Order: Next.js looks at the project root before src.
  return [root, pathIn(root, SOURCE_DIRECTORY)].find((parent) =>
    ROUTE_DIRECTORIES.some((name) =>
      repository.hasFilesUnder(pathIn(parent, name)),
    ),
  );
}

function fileNamesOf({ mayRunProxy }: NextConvention): string[] {
  const names = mayRunProxy ? [MIDDLEWARE, PROXY] : [MIDDLEWARE];

  return names.flatMap((name) =>
    NEXT_EXTENSIONS.map((extension) => `${name}.${extension}`),
  );
}

function newPathIn(
  { repository, root, convention }: PlaceInput,
  directory: string,
): string {
  const isTypescript = repository.existing(root, [TSCONFIG]).length > 0;
  const extension = isTypescript ? TYPESCRIPT_EXTENSION : JAVASCRIPT_EXTENSION;

  return pathIn(directory, `${convention.newFileName}.${extension}`);
}
