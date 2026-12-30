import { subset, validRange } from 'semver';
import {
  DEFAULT_EXPORT,
  NEW_MIDDLEWARE_FILE,
  VERCEL_BUILDS_SETTING,
  VERCEL_FUNCTIONS,
  VERCEL_HOST,
  VERCEL_JSON,
  VERCEL_MIDDLEWARE_FILES,
  VERCEL_SCOPE,
} from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { isHostCall, namesImportedFrom } from './host-call.js';
import { findMiddlewareExport } from './middleware-export.js';
import { vercelMiddlewareSource } from './middleware-source.js';
import { type HostInstallation, type SiteInput } from './next-planner.js';
import { type PackageManifest } from './package-manifest.js';
import { type SourceFile } from './setup-plan.js';
import { pathIn } from './site-path.js';
import { parseJsonObject, parseModule, propertyOf } from './syntax.js';

export function planVercel({
  repository,
  site,
  options,
}: SiteInput): HostInstallation | RefusalReason {
  const { root, manifest } = site;

  const refusal =
    platformRefusal(manifest, repository.text(pathIn(root, VERCEL_JSON))) ??
    packageRefusal(manifest);

  if (refusal !== undefined) {
    return refusal;
  }

  const existing = repository
    .existing(root, VERCEL_MIDDLEWARE_FILES)
    .map((path) => ({ path, content: repository.text(path) ?? '' }));

  if (!existing.every(isInstalled)) {
    return RefusalReason.VercelMiddlewareExists;
  }

  const [
    middleware = {
      path: pathIn(root, NEW_MIDDLEWARE_FILE),
      content: vercelMiddlewareSource(options),
    },
  ] = existing;

  return {
    middleware,
    dependencies: [
      { name: VERCEL_HOST.name, range: VERCEL_HOST.range },
      { name: VERCEL_FUNCTIONS.name, range: VERCEL_FUNCTIONS.range },
    ],
    warnings: [],
  };
}

function platformRefusal(
  { installed }: PackageManifest,
  vercelJson: string | undefined,
): RefusalReason | undefined {
  if (vercelJson === undefined) {
    return [...installed.keys()].some((name) => name.startsWith(VERCEL_SCOPE))
      ? undefined
      : RefusalReason.VercelNotConfirmed;
  }

  const settings = parseJsonObject(vercelJson);

  if (settings === undefined) {
    return RefusalReason.VercelConfigInvalid;
  }

  return propertyOf(settings, VERCEL_BUILDS_SETTING) === undefined
    ? undefined
    : RefusalReason.VercelLegacyBuilds;
}

function packageRefusal({
  installed,
  isEsm,
}: PackageManifest): RefusalReason | undefined {
  // Constraint: @axgrade/edge-vercel is ESM only, and Vercel compiles middleware.ts in the package's own module format.
  if (!isEsm) {
    return RefusalReason.VercelPackageNotEsm;
  }

  const range = installed.get(VERCEL_FUNCTIONS.name);

  const isAccepted =
    range === undefined ||
    (validRange(range) !== null && subset(range, VERCEL_FUNCTIONS.accepted));

  return isAccepted ? undefined : RefusalReason.DependencyConflict;
}

function isInstalled({ path, content }: SourceFile): boolean {
  const program = parseModule(path, content)?.program;

  if (program === undefined) {
    return false;
  }

  const exported = findMiddlewareExport(program, DEFAULT_EXPORT);

  return (
    typeof exported !== 'string' &&
    isHostCall(
      exported.definition,
      namesImportedFrom(program, VERCEL_HOST.name),
    )
  );
}
