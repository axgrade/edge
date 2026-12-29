import {
  isObjectExpression,
  isObjectProperty,
  type ObjectExpression,
} from '@babel/types';
import { EMPTY, ESM_PACKAGE } from './contract.js';
import { PackageField } from './enums/package-field.enum.js';
import { literalText, nameOf, parseJsonObject, propertyOf } from './syntax.js';

export interface PackageManifest {
  isEsm: boolean;
  installed: ReadonlyMap<string, string>;
  peers: ReadonlyMap<string, string>;
}

export function readPackageManifest(
  source: string,
): PackageManifest | undefined {
  const root = parseJsonObject(source);

  if (root === undefined) {
    return undefined;
  }

  const type = propertyOf(root, PackageField.Type);

  return {
    isEsm: type !== undefined && literalText(type) === ESM_PACKAGE,
    installed: new Map([
      ...rangesOf(root, PackageField.DevDependencies),
      ...rangesOf(root, PackageField.Dependencies),
    ]),
    peers: new Map(rangesOf(root, PackageField.PeerDependencies)),
  };
}

function rangesOf(root: ObjectExpression, field: string): [string, string][] {
  const ranges = propertyOf(root, field);

  if (!isObjectExpression(ranges)) {
    return [];
  }

  return ranges.properties
    .filter((property) => isObjectProperty(property))
    .map((property) => [
      nameOf(property.key) ?? EMPTY,
      literalText(property.value) ?? EMPTY,
    ]);
}
