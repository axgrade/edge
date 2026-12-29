import { LINE_FEED } from '../contract.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PnpmKeptSetting } from '../enums/pnpm-kept-setting.enum.js';
import { PnpmRefusedSetting } from '../enums/pnpm-refused-setting.enum.js';
import { PnpmRegistrySetting } from '../enums/pnpm-registry-setting.enum.js';
import { YarnKeptSetting } from '../enums/yarn-kept-setting.enum.js';
import { YarnPrivateSetting } from '../enums/yarn-private-setting.enum.js';
import { YarnRegistrySetting } from '../enums/yarn-registry-setting.enum.js';
import { captured } from './captured.js';
import { isRegistryRange } from './registry.js';
import {
  contentLinesOf,
  copyOf,
  namesPublicRegistry,
  refused,
  type Setting,
  type SettingsCopy,
} from './settings-copy.js';

const PNPM_REFUSED: ReadonlySet<string> = new Set(
  Object.values(PnpmRefusedSetting),
);

export function copyPnpmWorkspace(source: string): SettingsCopy {
  return copyYaml(source, {
    kept: Object.values(PnpmKeptSetting),
    registries: Object.values(PnpmRegistrySetting),
    credentials: [],
    isRefused: ({ name }) => PNPM_REFUSED.has(name),
  });
}

const YARN_PLUGINS = 'plugins';
const LIST_ITEM = /^\s*- .*$/gm;
const OFFICIAL_PLUGIN = '@yarnpkg/plugin-';

export function copyBerryYarnrc(source: string): SettingsCopy {
  return copyYaml(source, {
    kept: Object.values(YarnKeptSetting),
    registries: Object.values(YarnRegistrySetting),
    credentials: Object.values(YarnPrivateSetting),
    // Constraint: the official plugins do not change a lockfile; another one may, and its code never runs here.
    isRefused: ({ name, text }) =>
      name === YARN_PLUGINS &&
      (text.match(LIST_ITEM) ?? []).some(
        (plugin) => !plugin.includes(OFFICIAL_PLUGIN),
      ),
  });
}

interface YamlRules {
  kept: readonly string[];
  registries: readonly string[];
  credentials: readonly string[];
  isRefused: (setting: Setting) => boolean;
}

function copyYaml(source: string, rules: YamlRules): SettingsCopy {
  const settings = yamlSettingsOf(source);

  if (settings === undefined || settings.some(rules.isRefused)) {
    return refused(LockfileRefusalReason.SettingsUnsupported);
  }

  const isPrivate = settings.some(
    (setting) =>
      rules.credentials.includes(setting.name) ||
      (rules.registries.includes(setting.name) &&
        !namesPublicRegistry(setting)),
  );

  if (isPrivate) {
    return refused(LockfileRefusalReason.PrivateRegistry);
  }

  const kept = settings.filter(({ name }) => rules.kept.includes(name));

  return kept.some(hasOtherSource)
    ? refused(LockfileRefusalReason.DependencySourceUnsupported)
    : copyOf(kept);
}

const TOP_LEVEL_NAME = /^([A-Za-z]+):(?:\s|$)/;

function yamlSettingsOf(source: string): Setting[] | undefined {
  const settings: Setting[] = [];

  for (const line of contentLinesOf(source)) {
    const name = captured(TOP_LEVEL_NAME, line);
    const current = settings.at(-1);

    if (name !== undefined) {
      settings.push({ name, text: line });
    } else if (current !== undefined && /^[\s-]/.test(line)) {
      settings.splice(-1, 1, {
        name: current.name,
        text: `${current.text}${LINE_FEED}${line}`,
      });
    } else {
      return undefined;
    }
  }

  return settings;
}

const RANGE_SETTINGS: ReadonlySet<string> = new Set([
  PnpmKeptSetting.Catalog,
  PnpmKeptSetting.Catalogs,
  PnpmKeptSetting.Overrides,
  PnpmKeptSetting.PackageExtensions,
]);

const YAML_VALUE = /:\s+["']?([^"'#]*[^"'#\s])/;

function hasOtherSource({ name, text }: Setting): boolean {
  return (
    RANGE_SETTINGS.has(name) &&
    text
      .split(LINE_FEED)
      .map((line) => captured(YAML_VALUE, line))
      .some((range) => range !== undefined && !isRegistryRange(range))
  );
}
