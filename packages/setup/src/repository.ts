import { PACKAGE_JSON } from './contract.js';
import { type SourceFile } from './setup-plan.js';
import {
  directoryOf,
  fileNameOf,
  isInstalledCode,
  pathIn,
} from './site-path.js';

export class Repository {
  private readonly contents: ReadonlyMap<string, string>;

  constructor(files: readonly SourceFile[]) {
    this.contents = new Map(files.map(({ path, content }) => [path, content]));
  }

  text(path: string): string | undefined {
    return this.contents.get(path);
  }

  existing(directory: string, names: readonly string[]): string[] {
    return names
      .map((name) => pathIn(directory, name))
      .filter((path) => this.contents.has(path));
  }

  hasFilesUnder(directory: string): boolean {
    return [...this.contents.keys()].some((path) =>
      path.startsWith(`${directory}/`),
    );
  }

  packageRoots(): string[] {
    return [...this.contents.keys()]
      .filter((path) => fileNameOf(path) === PACKAGE_JSON)
      .filter((path) => !isInstalledCode(path))
      .map(directoryOf)
      .sort();
  }
}
