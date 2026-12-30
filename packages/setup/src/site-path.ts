import {
  CURRENT_DIRECTORY,
  EMPTY,
  EXTENSION_SEPARATOR,
  NODE_MODULES,
  PATH_SEPARATOR,
} from './contract.js';

export function pathIn(directory: string, name: string): string {
  return directory === EMPTY ? name : `${directory}/${name}`;
}

export function directoryOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf(PATH_SEPARATOR), 0));
}

export function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf(PATH_SEPARATOR) + 1);
}

export function extensionOf(path: string): string {
  return path.slice(path.lastIndexOf(EXTENSION_SEPARATOR) + 1);
}

export function normalisedRoot(siteRoot: string): string {
  return siteRoot
    .split(PATH_SEPARATOR)
    .filter((segment) => segment !== EMPTY && segment !== CURRENT_DIRECTORY)
    .join(PATH_SEPARATOR);
}

export function isInstalledCode(path: string): boolean {
  return path.split(PATH_SEPARATOR).includes(NODE_MODULES);
}

export function isInside(directory: string, root: string): boolean {
  return (
    root === EMPTY ||
    directory === root ||
    directory.startsWith(`${root}${PATH_SEPARATOR}`)
  );
}
