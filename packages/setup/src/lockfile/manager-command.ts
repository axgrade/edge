import { PackageManager } from '../enums/package-manager.enum.js';
import { pathIn } from '../site-path.js';

const NPM_INSTALL =
  'install --package-lock-only --ignore-scripts --no-audit --no-fund';

const PNPM_INSTALL =
  'install --lockfile-only --ignore-scripts --no-frozen-lockfile';

// Constraint: classic Yarn has no lockfile-only mode, so it downloads every package into the temporary directory.
const YARN_CLASSIC_INSTALL =
  'install --ignore-scripts --ignore-engines --no-bin-links --non-interactive --no-progress';

const YARN_BERRY_INSTALL = 'install --mode=update-lockfile';

const INSTALLS: Readonly<Record<PackageManager, string>> = {
  [PackageManager.Npm]: NPM_INSTALL,
  [PackageManager.Pnpm]: PNPM_INSTALL,
  [PackageManager.YarnClassic]: YARN_CLASSIC_INSTALL,
  [PackageManager.YarnBerry]: YARN_BERRY_INSTALL,
};

const YARN = 'yarn';

export function commandNameOf(manager: PackageManager): string {
  return manager === PackageManager.Npm || manager === PackageManager.Pnpm
    ? manager
    : YARN;
}

export function lockfileArgumentsOf(manager: PackageManager): string[] {
  return INSTALLS[manager].split(/ /);
}

const TOOL_INSTALL =
  'install --ignore-scripts --no-audit --no-fund --package-lock=false';

export function toolArgumentsOf(specifier: string): string[] {
  return [...TOOL_INSTALL.split(/ /), specifier];
}

const GLOBAL_CONFIG = 'npmrc';
const PNPM_IGNORE = 'ignore';

export interface ManagerSurroundings {
  home: string;
  path: string | undefined;
  proxy: string | undefined;
}

export function managerEnvironment({
  home,
  path,
  proxy,
}: ManagerSurroundings): Record<string, string | undefined> {
  // Constraint: nothing of the caller's environment reaches the manager except PATH, so no secret does.
  return {
    PATH: path,
    HOME: home,
    TMPDIR: home,
    CI: String(true),
    // Constraint: npm, pnpm and classic Yarn read the first two, later Yarns only their own settings; undefined sets nothing.
    HTTP_PROXY: proxy,
    HTTPS_PROXY: proxy,
    YARN_HTTP_PROXY: proxy,
    YARN_HTTPS_PROXY: proxy,
    npm_config_globalconfig: pathIn(home, GLOBAL_CONFIG),
    npm_config_ignore_scripts: String(true),
    npm_config_update_notifier: String(false),
    npm_config_manage_package_manager_versions: String(false),
    pnpm_config_ignore_scripts: String(true),
    pnpm_config_pm_on_fail: PNPM_IGNORE,
    // Constraint: otherwise pnpm accepts a release inside the site's waiting period and only writes an exception down.
    pnpm_config_minimum_release_age_strict: String(true),
    YARN_ENABLE_SCRIPTS: String(false),
    YARN_ENABLE_TELEMETRY: String(false),
    YARN_ENABLE_IMMUTABLE_INSTALLS: String(false),
    YARN_IGNORE_PATH: String(true),
  };
}
