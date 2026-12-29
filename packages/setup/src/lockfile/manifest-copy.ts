import {
  isObjectExpression,
  isObjectProperty,
  type Node,
  type ObjectExpression,
} from '@babel/types';
import { EMPTY } from '../contract.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { PnpmKeptSetting } from '../enums/pnpm-kept-setting.enum.js';
import { PnpmRefusedSetting } from '../enums/pnpm-refused-setting.enum.js';
import {
  endOf,
  literalText,
  nameOf,
  parseJsonObject,
  propertyOf,
  startOf,
} from '../syntax.js';
import { isRegistryRange } from './registry.js';
import { type SettingsCopy } from './settings-copy.js';

const RANGE_FIELDS = [
  PackageField.Dependencies,
  PackageField.DevDependencies,
  PackageField.OptionalDependencies,
  PackageField.PeerDependencies,
  PackageField.Overrides,
  PackageField.Resolutions,
  PnpmKeptSetting.PackageExtensions,
];

const PNPM_KEPT: ReadonlySet<string> = new Set(Object.values(PnpmKeptSetting));

const PNPM_REFUSED: ReadonlySet<string> = new Set(
  Object.values(PnpmRefusedSetting),
);

const UNREADABLE: SettingsCopy = {
  content: EMPTY,
  problem: LockfileRefusalReason.PackageJsonInvalid,
};

export function copyManifest(
  source: string,
  manager: PackageManager,
): SettingsCopy {
  const canonical = canonicalJson(source);
  const root = canonical === undefined ? undefined : parseJsonObject(canonical);

  if (canonical === undefined || root === undefined) {
    return UNREADABLE;
  }

  // Constraint: npm records engines in the lockfile; the other managers only use it to refuse the version that runs here.
  const dropped = new Set<string>([
    PackageField.PackageManager,
    PackageField.DevEngines,
    PackageField.Pnpm,
    ...(manager === PackageManager.Npm ? [] : [PackageField.Engines]),
  ]);

  const settings = propertyOf(root, PackageField.Pnpm);

  const kept = [
    ...propertiesOf(canonical, root).filter(({ name }) => !dropped.has(name)),
    ...(isObjectExpression(settings) ? [pnpmField(canonical, settings)] : []),
  ];

  return { content: objectText(kept), problem: problemOf(root, settings) };
}

export function canonicalJson(source: string): string | undefined {
  try {
    // Constraint: a repeated key counts once, as the manager reads it, so nothing hides behind a duplicate.
    return JSON.stringify(
      JSON.parse(source.replace(/^\uFEFF/, EMPTY)),
      null,
      2,
    );
  } catch {
    return undefined;
  }
}

interface JsonProperty {
  name: string;
  text: string;
}

function propertiesOf(
  source: string,
  object: ObjectExpression,
): JsonProperty[] {
  return object.properties
    .filter((property) => isObjectProperty(property))
    .map((property) => ({
      name: nameOf(property.key) ?? EMPTY,
      text: source.slice(startOf(property), endOf(property)),
    }));
}

function pnpmField(source: string, settings: ObjectExpression): JsonProperty {
  const kept = propertiesOf(source, settings).filter(({ name }) =>
    PNPM_KEPT.has(name),
  );

  return {
    name: PackageField.Pnpm,
    text: `${JSON.stringify(PackageField.Pnpm)}: ${objectText(kept)}`,
  };
}

function objectText(properties: readonly JsonProperty[]): string {
  return `{${properties.map(({ text }) => text).join()}}`;
}

function problemOf(
  root: ObjectExpression,
  settings: Node | undefined,
): LockfileRefusalReason | undefined {
  const pnpm = isObjectExpression(settings) ? [settings] : [];

  const isRefused = pnpm.some((object) =>
    object.properties
      .filter((property) => isObjectProperty(property))
      .some(({ key }) => PNPM_REFUSED.has(nameOf(key) ?? EMPTY)),
  );

  if (isRefused) {
    return LockfileRefusalReason.SettingsUnsupported;
  }

  const ranges = [root, ...pnpm]
    .flatMap((object) => RANGE_FIELDS.map((field) => propertyOf(object, field)))
    .flatMap(textsIn);

  return ranges.every(isRegistryRange)
    ? undefined
    : LockfileRefusalReason.DependencySourceUnsupported;
}

function textsIn(node: Node | undefined): string[] {
  if (isObjectExpression(node)) {
    return node.properties
      .filter((property) => isObjectProperty(property))
      .flatMap((property) => textsIn(property.value));
  }

  const text = node === undefined ? undefined : literalText(node);

  return text === undefined ? [] : [text];
}
