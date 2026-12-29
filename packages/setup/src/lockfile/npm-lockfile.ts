import { EMPTY, NODE_MODULES, PATH_SEPARATOR } from '../contract.js';
import { LockSection } from '../enums/lock-section.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { entryOf, importerOf, type LockfileView } from './lockfile-view.js';
import { childrenOf, parseBlocks, textOf } from './text-blocks.js';

const INSTALLED_PREFIX = `${NODE_MODULES}${PATH_SEPARATOR}`;

const SECTIONS: ReadonlySet<string> = new Set([
  LockSection.Packages,
  PackageField.Dependencies,
]);

export function readNpmLockfile(lockfile: string): LockfileView {
  const root = parseBlocks(lockfile);
  const packages = childrenOf(root, LockSection.Packages);

  const installed = packages
    .filter(({ name }) => name.includes(INSTALLED_PREFIX))
    .map((block) =>
      entryOf({
        key: block.name,
        name: block.name.split(INSTALLED_PREFIX).at(-1) ?? EMPTY,
        block,
      }),
    );

  // Constraint: version 2 repeats the tree for npm 6 in a second section, keyed by bare name.
  const repeated = childrenOf(root, PackageField.Dependencies).map((block) =>
    entryOf({ key: block.line, name: block.name, block }),
  );

  return {
    entries: [...installed, ...repeated],
    importers: packages
      .filter(({ name }) => !name.includes(INSTALLED_PREFIX))
      .map(({ name, children }) => importerOf(name, children)),
    settings: textOf(root.filter(({ name }) => !SECTIONS.has(name))),
  };
}
