import { EMPTY } from '../contract.js';
import { LockSection } from '../enums/lock-section.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { captured } from './captured.js';
import {
  entryOf,
  importerFieldOf,
  importerOf,
  type LockEntry,
  type LockfileView,
  type LockImporter,
} from './lockfile-view.js';
import {
  childrenOf,
  parseBlocks,
  type TextBlock,
  textOf,
} from './text-blocks.js';

const ROOT_IMPORTER: string = LockSection.RootImporter;
const ENTRY_NAME = /^\/?(@?[^@(]+)@/;

const IMPORTER_FIELDS: ReadonlySet<string> = new Set([
  PackageField.Dependencies,
  PackageField.DevDependencies,
  PackageField.OptionalDependencies,
]);

const SECTIONS: ReadonlySet<string> = new Set([
  ...IMPORTER_FIELDS,
  LockSection.Importers,
  LockSection.Packages,
  LockSection.Snapshots,
]);

export function readPnpmLockfile(lockfile: string): LockfileView {
  const root = parseBlocks(lockfile);

  return {
    entries: withoutPeers([
      ...entriesIn(root, LockSection.Packages),
      ...entriesIn(root, LockSection.Snapshots),
    ]),
    importers: importersOf(root),
    settings: textOf(root.filter(({ name }) => !SECTIONS.has(name))),
  };
}

function importersOf(root: readonly TextBlock[]): LockImporter[] {
  const importers = childrenOf(root, LockSection.Importers);

  // Constraint: version 6 of a repository with one package has no importers section; its fields sit at the top.
  if (importers.length === 0) {
    return [
      importerOf(
        EMPTY,
        root.filter(({ name }) => IMPORTER_FIELDS.has(name)),
      ),
    ];
  }

  return importers.map(({ name, children }) =>
    importerOf(name === ROOT_IMPORTER ? EMPTY : name, children),
  );
}

interface PnpmEntry extends LockEntry {
  peers: readonly string[];
}

function entriesIn(
  root: readonly TextBlock[],
  section: LockSection,
): PnpmEntry[] {
  return childrenOf(root, section).map((block) => ({
    ...entryOf({
      key: importerFieldOf(section, block.name),
      name: captured(ENTRY_NAME, block.name) ?? EMPTY,
      block,
    }),
    peers: childrenOf(block.children, PackageField.PeerDependencies).map(
      ({ name }) => name,
    ),
  }));
}

function withoutPeers(entries: readonly PnpmEntry[]): LockEntry[] {
  // Constraint: pnpm lists a resolved peer among the dependencies, but the site owns it, not the package that asks for it.
  const peers = new Set(
    entries.flatMap((entry) =>
      entry.peers.map((peer) => importerFieldOf(entry.name, peer)),
    ),
  );

  return entries.map(({ key, name, body, requires }) => ({
    key,
    name,
    body,
    requires: requires.filter(
      (required) => !peers.has(importerFieldOf(name, required)),
    ),
  }));
}
