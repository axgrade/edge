import { PATH_SEPARATOR } from '../contract.js';
import { LockSection } from '../enums/lock-section.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { childrenOf, type TextBlock, textOf } from './text-blocks.js';

export interface LockEntry {
  key: string;
  name: string;
  body: string;
  requires: readonly string[];
}

export interface LockImporter {
  directory: string;
  fields: ReadonlyMap<string, string>;
}

export interface LockfileView {
  entries: readonly LockEntry[];
  importers: readonly LockImporter[];
  settings: string;
}

interface EntrySource {
  key: string;
  name: string;
  block: TextBlock;
}

const REQUIRING_FIELDS = [
  PackageField.Dependencies,
  PackageField.OptionalDependencies,
  LockSection.Requires,
];

export function entryOf({ key, name, block }: EntrySource): LockEntry {
  return {
    key,
    name,
    body: textOf(block.children),
    requires: REQUIRING_FIELDS.flatMap((field) =>
      childrenOf(block.children, field).map((dependency) => dependency.name),
    ),
  };
}

export function importerOf(
  directory: string,
  blocks: readonly TextBlock[],
): LockImporter {
  return {
    directory,
    fields: new Map(
      blocks.flatMap(({ name, line, children }): [string, string][] =>
        children.length === 0
          ? [[line, line]]
          : children.map((child) => [
              importerFieldOf(name, child.name),
              textOf([child]),
            ]),
      ),
    ),
  };
}

export function importerFieldOf(field: string, name: string): string {
  return `${field}${PATH_SEPARATOR}${name}`;
}
