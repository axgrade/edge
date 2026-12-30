import { EMPTY, LIST_SEPARATOR } from '../contract.js';
import { LockSection } from '../enums/lock-section.enum.js';
import { captured } from './captured.js';
import {
  entryOf,
  importerOf,
  type LockEntry,
  type LockfileView,
} from './lockfile-view.js';
import { parseBlocks, type TextBlock, textOf } from './text-blocks.js';

const QUOTES_AND_COLON = /"|:$/g;
const DESCRIPTOR_NAME = /^(@?[^@]+)@/;
const WORKSPACE = /@workspace:([^"]*)"?$/;
const METADATA: string = LockSection.Metadata;
const ROOT_IMPORTER: string = LockSection.RootImporter;
const RESOLUTION = 'resolution';

export function readYarnLockfile(lockfile: string): LockfileView {
  const root = parseBlocks(lockfile);
  const packages = root.filter(({ name }) => name !== METADATA);

  return {
    entries: packages
      .filter((block) => workspaceOf(block) === undefined)
      .flatMap(entriesOf),
    importers: packages.flatMap((block) => {
      const directory = workspaceOf(block);

      return directory === undefined
        ? []
        : [
            importerOf(
              directory === ROOT_IMPORTER ? EMPTY : directory,
              block.children,
            ),
          ];
    }),
    settings: textOf(root.filter(({ name }) => name === METADATA)),
  };
}

function entriesOf(block: TextBlock): LockEntry[] {
  // Constraint: one entry answers several ranges, so a range that joins an existing entry reads as an addition.
  return block.line
    .replace(QUOTES_AND_COLON, EMPTY)
    .split(LIST_SEPARATOR)
    .map((descriptor) =>
      entryOf({
        key: descriptor,
        name: captured(DESCRIPTOR_NAME, descriptor) ?? EMPTY,
        block,
      }),
    );
}

function workspaceOf({ children }: TextBlock): string | undefined {
  const resolution = children.find(({ name }) => name === RESOLUTION);

  return captured(WORKSPACE, resolution?.line ?? EMPTY);
}
