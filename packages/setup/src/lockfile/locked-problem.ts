import { EMPTY } from '../contract.js';
import { LockSection } from '../enums/lock-section.enum.js';
import { LockfileRefusalReason } from '../enums/lockfile-refusal-reason.enum.js';
import { PackageField } from '../enums/package-field.enum.js';
import { PackageManager } from '../enums/package-manager.enum.js';
import { withLineFeeds } from './line-breaks.js';
import { hasWrittenForm, withoutMessages } from './lockfile-form.js';
import { isRegistryRange, lockedSourceProblem } from './registry.js';
import { parseBlocks, type TextBlock } from './text-blocks.js';

export function lockedProblem(
  manager: PackageManager,
  text: string,
): LockfileRefusalReason | undefined {
  const lockfile =
    manager === PackageManager.Pnpm
      ? withoutMessages(withLineFeeds(text))
      : withLineFeeds(text);

  if (!hasWrittenForm(manager, lockfile)) {
    return LockfileRefusalReason.DependencySourceUnsupported;
  }

  return (
    lockedSourceProblem(manager, lockfile) ??
    (asksOnlyRegistry(manager, lockfile)
      ? undefined
      : LockfileRefusalReason.DependencySourceUnsupported)
  );
}

function asksOnlyRegistry(manager: PackageManager, lockfile: string): boolean {
  // Constraint: npm and Yarn download the range a locked package asks for when no entry answers it; pnpm writes the resolved version there, and its form already excludes an address.
  return (
    manager === PackageManager.Pnpm ||
    rangesIn(parseBlocks(lockfile)).every(isRegistryRange)
  );
}

const ASKING_FIELDS: ReadonlySet<string> = new Set([
  PackageField.Dependencies,
  PackageField.OptionalDependencies,
  PackageField.PeerDependencies,
  PackageField.DevDependencies,
  LockSection.Requires,
]);

const NAMED_RANGE = /^(?:"[^"]*"|[^\s":]+):? (?:"([^"]*)"|(.*))$/;

function rangesIn(blocks: readonly TextBlock[]): string[] {
  return blocks.flatMap(({ name, children }) => [
    ...(ASKING_FIELDS.has(name)
      ? children.filter((child) => child.children.length === 0).map(rangeOf)
      : []),
    ...rangesIn(children),
  ]);
}

function rangeOf({ line }: TextBlock): string {
  const [, quoted, bare] = NAMED_RANGE.exec(line) ?? [];

  return quoted ?? bare ?? EMPTY;
}
