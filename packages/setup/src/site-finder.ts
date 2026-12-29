import {
  INDEX_HTML,
  NEXT_PACKAGE,
  OTHER_SITE_FRAMEWORKS,
  PACKAGE_JSON,
  SERVER_PACKAGES,
  STATIC_BUILDERS,
  VERCEL_JSON,
  VITE,
} from './contract.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { SiteKind } from './enums/site-kind.enum.js';
import {
  type PackageManifest,
  readPackageManifest,
} from './package-manifest.js';
import { refuse } from './refusal.js';
import { type Repository } from './repository.js';
import { type SetupRefusal } from './setup-plan.js';
import { normalisedRoot, pathIn } from './site-path.js';

export interface Site {
  root: string;
  kind: SiteKind;
  manifest: PackageManifest;
  packageJson: string;
}

export function findSite(
  repository: Repository,
  siteRoot: string | undefined,
): Site | SetupRefusal {
  if (siteRoot !== undefined) {
    return siteAt(repository, normalisedRoot(siteRoot));
  }

  const roots = repository.packageRoots();

  const candidates = roots.filter((root) => 'root' in siteAt(repository, root));

  if (candidates.length > 1) {
    return refuse(RefusalReason.SiteAmbiguous, { candidates });
  }

  // Order: with no site at all, the first package explains why, and '' says that there is no package.json.
  return siteAt(repository, candidates[0] ?? roots[0] ?? '');
}

function siteAt(repository: Repository, root: string): Site | SetupRefusal {
  const packageJson = repository.text(pathIn(root, PACKAGE_JSON));

  if (packageJson === undefined) {
    return refuse(RefusalReason.PackageJsonMissing);
  }

  const manifest = readPackageManifest(packageJson);

  if (manifest === undefined) {
    return refuse(RefusalReason.PackageJsonInvalid);
  }

  const kind = siteKindOf(manifest, {
    hasIndex: repository.existing(root, [INDEX_HTML]).length > 0,
    hasVercelConfig: repository.existing(root, [VERCEL_JSON]).length > 0,
  });

  return kind === undefined
    ? refuse(RefusalReason.FrameworkUnsupported)
    : { root, kind, manifest, packageJson };
}

interface StaticEvidence {
  hasIndex: boolean;
  hasVercelConfig: boolean;
}

function siteKindOf(
  { installed, peers }: PackageManifest,
  { hasIndex, hasVercelConfig }: StaticEvidence,
): SiteKind | undefined {
  const uses = (names: readonly string[]) =>
    names.some((name) => installed.has(name));

  if (installed.has(NEXT_PACKAGE)) {
    // Constraint: a package that also takes next as a peer is a library of components, not a site.
    return peers.has(NEXT_PACKAGE) ? undefined : SiteKind.Next;
  }

  if (uses(OTHER_SITE_FRAMEWORKS)) {
    return SiteKind.Unsupported;
  }

  // Constraint: libraries use Vite too; only a site has an index.html next to its package.json.
  const isPage = hasIndex && (hasVercelConfig || installed.has(VITE));

  if (!isPage && !uses(STATIC_BUILDERS)) {
    return undefined;
  }

  return uses(SERVER_PACKAGES) ? SiteKind.Unsupported : SiteKind.Static;
}
