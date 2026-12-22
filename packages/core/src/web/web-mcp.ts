import { type DiscoveryFileEntry } from '../contract.js';
import { DiscoveryFilePath } from '../enums/discovery-file-path.enum.js';
import { fieldsOf } from './parse-json.js';

// Constraint: the manifest's optional webMcp, opt-in per installation; absent means off.
export interface WebMcpFields {
  webMcp: WebMcp;
}

export interface WebMcp {
  scriptPath: string;
}

export function isWebMcpScript(path: string | undefined): boolean {
  return path === DiscoveryFilePath.WebMcpScript.valueOf();
}

export function filesAllowedBy(
  webMcp: unknown,
  files: readonly DiscoveryFileEntry[],
): DiscoveryFileEntry[] {
  const { scriptPath } = fieldsOf<keyof WebMcp>(webMcp);

  // Constraint: only the contract's own path turns WebMCP on, never another path or origin. Off, the script leaves
  // `files`, so its path is the origin's and no page names it; from here on WebMCP is on exactly when `files` lists it.
  return files.filter(
    ({ path }) => !isWebMcpScript(path) || path === scriptPath,
  );
}
