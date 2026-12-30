import { EMPTY } from '../contract.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { NpmrcKeptSetting } from '../enums/npmrc-kept-setting.enum.js';
import { NpmrcRefusedSetting } from '../enums/npmrc-refused-setting.enum.js';
import { captured } from './captured.js';
import {
  contentLinesOf,
  copyOf,
  namesPublicRegistry,
  refused,
  type SettingsCopy,
} from './settings-copy.js';

const KEPT: ReadonlySet<string> = new Set(Object.values(NpmrcKeptSetting));

const REFUSED: ReadonlySet<string> = new Set(
  Object.values(NpmrcRefusedSetting),
);

const VARIABLE = '${';
const NPMRC_LINE = /^([^=]+?)\s*(?:=.*)?$/;
const REGISTRY_NAME = /(?:^|:)registry$/;
const CREDENTIAL_NAME = /^\/\/|^_|^(?:username|email|cafile|certfile|keyfile)$/;

export function copyNpmrc(source: string): SettingsCopy {
  const settings = contentLinesOf(source).map((line) => ({
    name: (captured(NPMRC_LINE, line.trim()) ?? EMPTY).replaceAll(
      /["']/g,
      EMPTY,
    ),
    text: line,
  }));

  const isPrivate = settings.some(
    (setting) =>
      CREDENTIAL_NAME.test(setting.name) ||
      (REGISTRY_NAME.test(setting.name) && !namesPublicRegistry(setting)),
  );

  if (isPrivate) {
    return refused(LockfileRefusalReason.PrivateRegistry);
  }

  return settings.some(({ name }) => REFUSED.has(name))
    ? refused(LockfileRefusalReason.SettingsUnsupported)
    : copyOf(
        settings.filter(
          ({ name, text }) => KEPT.has(name) && !text.includes(VARIABLE),
        ),
      );
}

const CLASSIC_REGISTRY = /^"?(?:@[^"\s]*:)?registry"?\s/;

export function copyClassicYarnrc(source: string): SettingsCopy {
  const registries = contentLinesOf(source)
    .filter((line) => CLASSIC_REGISTRY.test(line))
    .map((text) => ({ name: EMPTY, text }));

  return registries.every(namesPublicRegistry)
    ? copyOf([])
    : refused(LockfileRefusalReason.PrivateRegistry);
}
