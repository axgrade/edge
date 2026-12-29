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

const KEY_STEP =
  'Set AXGRADE_EDGE_KEY as a secret variable in the settings of your hosting platform, never in a file of the repository.';

const DEPLOY_STEP =
  'Deploy. Until the variable is set, the installed code does nothing.';

export const MANUAL_STEPS: Readonly<Record<SetupRuntime, readonly string[]>> = {
  [SetupRuntime.Next]: [
    'Use a supported Next.js version and add @axgrade/edge-next with your package manager.',
    'Export withAxgrade(yourMiddleware) from the middleware file (proxy file on Next.js 16) next to your app or pages directory.',
    'Add the recommended matcher; if your code was written for some paths only, guard it by path first: https://github.com/axgrade/edge/tree/main/packages/next#matcher',
    KEY_STEP,
    DEPLOY_STEP,
  ],
  [SetupRuntime.Vercel]: [
    'Add @axgrade/edge-vercel and @vercel/functions with your package manager.',
    'Create or extend middleware.ts at the project root: https://github.com/axgrade/edge/tree/main/packages/vercel#install',
    KEY_STEP,
    DEPLOY_STEP,
  ],
};

export const GENERAL_STEPS: readonly string[] = [
  'Choose the guide of your runtime and follow it: https://github.com/axgrade/edge#readme',
  KEY_STEP,
  DEPLOY_STEP,
];
