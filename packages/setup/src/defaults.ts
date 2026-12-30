import { LockfileRefusalReason } from './enums/lockfile-refusal-reason.enum.js';
import { ManualStep } from './enums/manual-step.enum.js';
import { PackageManager } from './enums/package-manager.enum.js';
import { PlanWarning } from './enums/plan-warning.enum.js';
import { RefusalReason } from './enums/refusal-reason.enum.js';
import { SetupRuntime } from './enums/setup-runtime.enum.js';

export const REFUSAL_MESSAGES: Readonly<Record<RefusalReason, string>> = {
  [RefusalReason.HostInvalid]:
    'A site host is not a bare domain name such as shop.example.',
  [RefusalReason.PackageJsonMissing]:
    'There is no package.json at the site root.',
  [RefusalReason.PackageJsonInvalid]: 'The package.json is not valid JSON.',
  [RefusalReason.SiteAmbiguous]:
    'The repository holds more than one site; choose the directory of the one to install.',
  [RefusalReason.FrameworkUnsupported]:
    'No Next.js app and no static site or SPA we recognise was found.',
  [RefusalReason.DependencyConflict]:
    'The site depends on a version of @vercel/functions that the AxGrade package does not accept.',
  [RefusalReason.NextVersionUnsupported]:
    'This Next.js version is not supported: use 13.5.9+, 14.2.25+, 15.2.3+ or 16.',
  [RefusalReason.NextVersionUncertain]:
    'The Next.js range in package.json also allows versions that are not supported, or does not name a version; raise it to the version you run.',
  [RefusalReason.NextRoutesMissing]:
    'No app or pages directory was found, so the place of the middleware is unknown.',
  [RefusalReason.NextConfigUnclear]:
    'The Next.js config could not be read, or decides its output when it runs.',
  [RefusalReason.NextStaticExport]:
    'The app is a static export, which runs no middleware.',
  [RefusalReason.NextBasePath]:
    'The app is served under a base path, so it does not answer for the root of the domain.',
  [RefusalReason.NextPageExtensions]:
    'Custom page extensions change the name the middleware file must have.',
  [RefusalReason.MiddlewareAmbiguous]:
    'More than one middleware or proxy file was found.',
  [RefusalReason.MiddlewareMisplaced]:
    'A middleware file sits where Next.js does not run it; it must be next to the app or pages directory.',
  [RefusalReason.MiddlewareUnreadable]:
    'The middleware file could not be parsed.',
  [RefusalReason.MiddlewareCommonJs]:
    'The middleware file uses CommonJS exports.',
  [RefusalReason.MiddlewareExportUnclear]:
    'The middleware file does not export exactly one function we can identify.',
  [RefusalReason.MiddlewareReexported]:
    'The middleware is defined in another file and only exported here.',
  [RefusalReason.MatcherNotLiteral]:
    'The matcher is not a literal, so its reach is unknown.',
  [RefusalReason.MatcherTooNarrow]:
    'The middleware runs on part of the site only; widening it would run your code on pages it was not written for.',
  [RefusalReason.VercelNotConfirmed]:
    'Nothing in the site shows that it is deployed on Vercel (no vercel.json and no @vercel/ package).',
  [RefusalReason.VercelConfigInvalid]: 'The vercel.json is not valid JSON.',
  [RefusalReason.VercelLegacyBuilds]:
    'The vercel.json uses the legacy builds setting.',
  [RefusalReason.VercelPackageNotEsm]:
    'The package.json does not set "type": "module", which the AxGrade middleware needs on Vercel.',
  [RefusalReason.VercelMiddlewareExists]:
    'The site already has a middleware file, and Vercel runs only one.',
};

export const WARNING_MESSAGES: Readonly<Record<PlanWarning, string>> = {
  [PlanWarning.ApiPagesSkipped]:
    'The matcher skips every path that starts with /api, so pages such as /api-docs have no version for agents.',
  [PlanWarning.LibraryMiddleware]:
    'The middleware is built by a call whose code we do not see. Its redirects, its refusals and its rewrites to another page also hold for agents; check a closed page after the installation.',
};

export const KEYLESS_STEPS: ReadonlyMap<string, string> = new Map([
  [ManualStep.SetKey, ManualStep.PassInstallation],
  [ManualStep.Deploy, ManualStep.DeployKeyless],
]);

export const MANUAL_STEPS: Readonly<Record<SetupRuntime, readonly string[]>> = {
  [SetupRuntime.Next]: [
    'Use a supported Next.js version and add @axgrade/edge-next with your package manager.',
    'Export withAxgrade(yourMiddleware) from the middleware file (proxy file on Next.js 16) next to your app or pages directory.',
    'Add the recommended matcher; if your code was written for some paths only, guard it by path first: https://github.com/axgrade/edge/tree/main/packages/next#matcher',
    ManualStep.SetKey,
    ManualStep.Deploy,
  ],
  [SetupRuntime.Vercel]: [
    'Add @axgrade/edge-vercel and @vercel/functions with your package manager.',
    'Create or extend middleware.ts at the project root: https://github.com/axgrade/edge/tree/main/packages/vercel#install',
    ManualStep.SetKey,
    ManualStep.Deploy,
  ],
};

export const GENERAL_STEPS: readonly string[] = [
  'Choose the guide of your runtime and follow it: https://github.com/axgrade/edge#readme',
  ManualStep.SetKey,
  ManualStep.Deploy,
];

export const LOCKFILE_REFUSAL_MESSAGES: Readonly<
  Record<LockfileRefusalReason, string>
> = {
  [LockfileRefusalReason.LockfileMissing]:
    'No lockfile was found next to the site or above it.',
  [LockfileRefusalReason.ManagerUnclear]:
    'The package manager is not npm, pnpm or Yarn, there is more than one lockfile, or package.json names another manager.',
  [LockfileRefusalReason.LockfileVersionUnsupported]:
    'The lockfile has a format version that is not supported.',
  [LockfileRefusalReason.PackageJsonInvalid]:
    'A package.json of the workspace is not valid JSON.',
  [LockfileRefusalReason.PrivateRegistry]:
    'The repository uses a private registry or a registry credential.',
  [LockfileRefusalReason.DependencySourceUnsupported]:
    'A dependency comes from git, a URL, a patch or a local folder outside the workspace, or is written in a form that could hide one.',
  [LockfileRefusalReason.SettingsUnsupported]:
    'The package manager settings run code of the repository or could not be read.',
  [LockfileRefusalReason.ReleaseTooRecent]:
    'The package manager does not accept the AxGrade release yet because it is too recent; try again in a few days.',
  [LockfileRefusalReason.OtherDependencyChanged]:
    'The new lockfile would change something other than the AxGrade packages.',
  [LockfileRefusalReason.ManagerFailed]:
    'The package manager could not update the lockfile.',
  [LockfileRefusalReason.TimedOut]:
    'The package manager took too long to update the lockfile.',
};

export const LOCKFILE_TIMEOUT_MS = 300_000;

export interface ManagerRelease {
  name: string;
  version: string;
  format: string;
}

const YARN_BERRY = '@yarnpkg/cli-dist';

// Constraint: exact releases checked by this repository, never the one a customer names, so a customer cannot choose the code that runs. One release rewrites the lockfiles of another of the same format, so a format may list several, tried in order.
export const MANAGER_RELEASES: Readonly<
  Record<PackageManager, readonly ManagerRelease[]>
> = {
  [PackageManager.Npm]: [
    { name: 'npm', version: '11.21.3', format: '3' },
    { name: 'npm', version: '11.21.3', format: '2' },
  ],
  [PackageManager.Pnpm]: [
    { name: 'pnpm', version: '10.34.10', format: '9.0' },
    { name: 'pnpm', version: '9.15.9', format: '9.0' },
    { name: 'pnpm', version: '12.31.0', format: '9.0' },
    { name: 'pnpm', version: '8.15.9', format: '6.0' },
  ],
  [PackageManager.YarnClassic]: [
    { name: 'yarn', version: '1.22.22', format: '1' },
  ],
  [PackageManager.YarnBerry]: [
    { name: YARN_BERRY, version: '4.19.0', format: '10' },
    { name: YARN_BERRY, version: '4.14.1', format: '9' },
    { name: YARN_BERRY, version: '4.13.0', format: '8' },
    { name: YARN_BERRY, version: '4.0.2', format: '8' },
    { name: YARN_BERRY, version: '3.8.7', format: '6' },
  ],
};
