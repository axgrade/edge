import { GitHost } from '../enums/git-host.enum.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { PublicRegistry } from '../enums/public-registry.enum.js';

const PUBLIC_REGISTRIES: ReadonlySet<string> = new Set(
  Object.values(PublicRegistry),
);

const GIT_HOSTS: ReadonlySet<string> = new Set(Object.values(GitHost));

const WEB_ADDRESS = /^https?:/;

export function isPublicRegistry(address: string): boolean {
  return (
    WEB_ADDRESS.test(address) &&
    URL.canParse(address) &&
    PUBLIC_REGISTRIES.has(new URL(address).hostname)
  );
}

// Constraint: a range, a tag, an alias or a package of the same workspace; git, tarballs, patches and local folders need files or hosts this step does not reach.
const REGISTRY_RANGE = /^(?:npm:[^:]*|(?:workspace|catalog):.*|[^:/]*)$/;

export function isRegistryRange(range: string): boolean {
  return REGISTRY_RANGE.test(range);
}

const LOCKED_SOURCES: Readonly<Record<PackageManager, RegExp>> = {
  [PackageManager.Npm]:
    /"resolved": "(?![^":]*",\n *"link": true)([^"]*)"|"(?:version|name)": "(?!file:)([^"]*:[^"]*)"/g,
  [PackageManager.Pnpm]: /resolution: \{[^\n]*?\b(?:tarball|repo): ([^,}\s]+)/g,
  [PackageManager.YarnClassic]: /^ +resolved "([^"]*)"/gm,
  [PackageManager.YarnBerry]:
    /^ +resolution: "@?[^@"]+@(?!npm:[\w.+-]*"|workspace:[^:"]*"|patch:[^:"#@]+@(?:npm%3A)?[\w.+-]+#[\w~!]*builtin<compat\/\w+>(?:::version=[\w.%+-]+&hash=\w+)?")([^"]*)"/gm,
};

const YARN_ARCHIVE = '::__archiveUrl=';

export function lockedSourceProblem(
  manager: PackageManager,
  lockfile: string,
): LockfileRefusalReason | undefined {
  const problems = [...lockfile.matchAll(LOCKED_SOURCES[manager])]
    .map(([, address, version]) => address ?? version)
    .filter((source) => source !== undefined)
    .filter((source) => !isPublicRegistry(source))
    .map((source) =>
      isPrivateArchive(source)
        ? LockfileRefusalReason.PrivateRegistry
        : LockfileRefusalReason.DependencySourceUnsupported,
    );

  return problems[0];
}

function isPrivateArchive(source: string): boolean {
  if (source.includes(YARN_ARCHIVE)) {
    return true;
  }

  return (
    WEB_ADDRESS.test(source) &&
    URL.canParse(source) &&
    !GIT_HOSTS.has(new URL(source).hostname)
  );
}
