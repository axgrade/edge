import { addDependency } from './add-dependency.js';
import { EDGE_KEY_VARIABLE, PACKAGE_JSON } from './contract.js';
import { FileChangeKind } from './enums/file-change-kind.enum.js';
import { PlanKind } from './enums/plan-kind.enum.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { SetupRuntime } from './enums/setup-runtime.enum.js';
import { SiteKind } from './enums/site-kind.enum.js';
import { hostnamesOf } from './hostnames.js';
import {
  type HostInstallation,
  planNext,
  type SiteInput,
} from './next-planner.js';
import { refuse, withoutKeySteps } from './refusal.js';
import { Repository } from './repository.js';
import {
  type FileChange,
  type HostOptions,
  type SetupInput,
  type SetupPlan,
  type SetupRefusal,
  type SourceFile,
} from './setup-plan.js';
import { findSite, type Site } from './site-finder.js';
import { pathIn } from './site-path.js';
import { planVercel } from './vercel-planner.js';

export function planSetup({
  files,
  siteRoot,
  hosts,
  installation,
  domainProof,
}: SetupInput): SetupPlan | SetupRefusal {
  const outcome = planFiles({
    files,
    siteRoot,
    hosts,
    installation,
    domainProof,
  });

  return outcome.kind === PlanKind.Refused && installation
    ? withoutKeySteps(outcome)
    : outcome;
}

function planFiles({
  files,
  siteRoot,
  hosts,
  ...credentials
}: SetupInput): SetupPlan | SetupRefusal {
  const hostnames = hostnamesOf(hosts);

  if (hostnames === undefined) {
    return refuse(RefusalReason.HostInvalid);
  }

  const repository = new Repository(files);
  const site = findSite(repository, siteRoot);

  if ('reason' in site) {
    return site;
  }

  return planSite({
    repository,
    site,
    options: { ...credentials, hosts: hostnames },
  });
}

function planSite(input: SiteInput): SetupPlan | SetupRefusal {
  const { repository, site, options } = input;

  if (site.kind === SiteKind.Unsupported) {
    return refuse(RefusalReason.FrameworkUnsupported);
  }

  const isNext = site.kind === SiteKind.Next;
  const runtime = isNext ? SetupRuntime.Next : SetupRuntime.Vercel;
  const installation = isNext ? planNext(input) : planVercel(input);

  return typeof installation === 'string'
    ? refuse(installation, { runtime })
    : setupPlan({ repository, site, runtime, installation, options });
}

interface PlanParts {
  repository: Repository;
  site: Site;
  runtime: SetupRuntime;
  installation: HostInstallation;
  options: HostOptions;
}

function setupPlan({
  repository,
  site,
  runtime,
  installation,
  options,
}: PlanParts): SetupPlan {
  const dependencies = installation.dependencies.filter(
    ({ name }) => !site.manifest.installed.has(name),
  );

  const packageJson = {
    path: pathIn(site.root, PACKAGE_JSON),
    content: dependencies.reduce(addDependency, site.packageJson),
  };

  // Constraint: an installed file is left as it is, so one written for a key still needs the key.
  const isKeyless =
    options.installation &&
    installation.middleware.content.includes(options.installation);

  return {
    kind: PlanKind.Planned,
    runtime,
    siteRoot: site.root,
    files: [packageJson, installation.middleware].flatMap((file) =>
      changeOf(repository, file),
    ),
    dependencies,
    variables: isKeyless ? [] : [{ name: EDGE_KEY_VARIABLE, isSecret: true }],
    warnings: installation.warnings,
  };
}

function changeOf(repository: Repository, file: SourceFile): FileChange[] {
  const current = repository.text(file.path);

  if (current === file.content) {
    return [];
  }

  const change =
    current === undefined ? FileChangeKind.Created : FileChangeKind.Updated;

  return [{ ...file, change }];
}
