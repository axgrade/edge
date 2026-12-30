import { NEXT_CONFIG_FILES, NEXT_HOST, NEXT_PACKAGE } from './contract.js';
import { type PlanWarning } from './enums/plan-warning.enum.js';
import { type RefusalReason } from './enums/refusal-reason.enum.js';
import { type MiddlewarePlace, middlewarePlaceOf } from './middleware-place.js';
import { nextMiddlewareSource } from './middleware-source.js';
import { nextConfigRefusal } from './next-config.js';
import { nextConventionOf } from './next-version.js';
import { type Repository } from './repository.js';
import {
  type AddedDependency,
  type HostOptions,
  type SourceFile,
} from './setup-plan.js';
import { type Site } from './site-finder.js';
import { extensionOf } from './site-path.js';
import { wrapMiddleware } from './wrap-middleware.js';

export interface SiteInput {
  repository: Repository;
  site: Site;
  options: HostOptions;
}

export interface HostInstallation {
  middleware: SourceFile;
  dependencies: readonly AddedDependency[];
  warnings: readonly PlanWarning[];
}

export function planNext({
  repository,
  site,
  options,
}: SiteInput): HostInstallation | RefusalReason {
  const { root, manifest } = site;

  const convention = nextConventionOf(
    manifest.installed.get(NEXT_PACKAGE) ?? '',
  );

  if (typeof convention === 'string') {
    return convention;
  }

  const place = middlewarePlaceOf({ repository, root, convention });

  if (typeof place === 'string') {
    return place;
  }

  const content =
    configRefusal(repository, { root, place }) ??
    middlewareContent(repository, { place, options });

  return typeof content === 'string'
    ? content
    : {
        middleware: { path: place.path, content: content.content },
        dependencies: [{ name: NEXT_HOST.name, range: NEXT_HOST.range }],
        warnings: content.warnings,
      };
}

interface ConfigCheck {
  root: string;
  place: MiddlewarePlace;
}

function configRefusal(
  repository: Repository,
  { root, place }: ConfigCheck,
): RefusalReason | undefined {
  return repository
    .existing(root, NEXT_CONFIG_FILES)
    .map((path) =>
      nextConfigRefusal({
        path,
        source: repository.text(path) ?? '',
        extension: extensionOf(place.path),
      }),
    )
    .find((reason) => reason !== undefined);
}

interface MiddlewareRequest {
  place: MiddlewarePlace;
  options: HostOptions;
}

function middlewareContent(
  repository: Repository,
  { place, options }: MiddlewareRequest,
): ReturnType<typeof wrapMiddleware> {
  const source = repository.text(place.path);

  return source === undefined
    ? { content: nextMiddlewareSource(options), warnings: [] }
    : wrapMiddleware({ ...place, source, options });
}
