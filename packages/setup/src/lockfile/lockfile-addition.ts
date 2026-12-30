import { PackageField } from '../enums/package-field.enum.js';
import {
  importerFieldOf,
  type LockEntry,
  type LockfileView,
  type LockImporter,
} from './lockfile-view.js';

export interface LockfileChange {
  before: LockfileView;
  after: LockfileView;
  siteDirectory: string;
  added: readonly string[];
}

export function isOnlyAddition(change: LockfileChange): boolean {
  const { before, after, added } = change;

  return (
    before.settings === after.settings &&
    areImportersKept(change) &&
    areEntriesKept(before.entries, after.entries) &&
    areNewEntriesOurs(change) &&
    added.every((name) => after.entries.some((entry) => entry.name === name))
  );
}

function areImportersKept({
  before,
  after,
  siteDirectory,
  added,
}: LockfileChange): boolean {
  const importers = new Map(
    after.importers.map(({ directory, fields }) => [directory, fields]),
  );

  // Constraint: only the lockfile of classic Yarn has no importers; its entries alone show the addition.
  const isSiteListed =
    before.importers.length === 0 || importers.has(siteDirectory);

  return (
    isSiteListed &&
    before.importers.length === after.importers.length &&
    before.importers.every((importer) =>
      isImporterKept(importer, {
        fields: importers.get(importer.directory) ?? new Map(),
        added: importer.directory === siteDirectory ? added : [],
      }),
    )
  );
}

interface ExpectedImporter {
  fields: LockImporter['fields'];
  added: readonly string[];
}

function isImporterKept(
  importer: LockImporter,
  { fields, added }: ExpectedImporter,
): boolean {
  const isKept = [...importer.fields].every(
    ([field, content]) => fields.get(field) === content,
  );

  const areAdded = added.every((name) =>
    fields.has(importerFieldOf(PackageField.Dependencies, name)),
  );

  return (
    isKept && areAdded && fields.size === importer.fields.size + added.length
  );
}

function areEntriesKept(
  before: readonly LockEntry[],
  after: readonly LockEntry[],
): boolean {
  const bodies = new Map(after.map(({ key, body }) => [key, body]));

  return before.every(({ key, body }) => bodies.get(key) === body);
}

function areNewEntriesOurs({ before, after, added }: LockfileChange): boolean {
  const known = new Set(before.entries.map(({ key }) => key));
  const created = after.entries.filter(({ key }) => !known.has(key));
  const ours = new Set(added);

  // Order: a Set visits what is added while it is read, so this follows the dependencies of our dependencies.
  for (const name of ours) {
    created
      .filter((entry) => entry.name === name)
      .flatMap(({ requires }) => requires)
      .forEach((required) => ours.add(required));
  }

  return created.every(({ name }) => ours.has(name));
}
