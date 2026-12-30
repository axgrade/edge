import { PACKAGE_JSON } from '../contract.js';
import { LockfileName } from '../enums/lockfile-name.enum.js';
import { SettingsFile } from '../enums/settings-file.enum.js';
import { fileNameOf, isInstalledCode } from '../site-path.js';

const LOCKFILE_INPUTS: ReadonlySet<string> = new Set([
  PACKAGE_JSON,
  ...Object.values(LockfileName),
  ...Object.values(SettingsFile),
]);

export function listLockfileFiles(tree: readonly string[]): string[] {
  return tree.filter(
    (path) => LOCKFILE_INPUTS.has(fileNameOf(path)) && !isInstalledCode(path),
  );
}
