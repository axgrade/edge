import {
  type DiscoveryFileEntry,
  type EdgeManifest,
} from '../../src/gateway-types.js';

export function discoveryFileAt(
  manifest: EdgeManifest,
  path: string,
): DiscoveryFileEntry | undefined {
  return manifest.files.find((entry) => entry.path === path);
}
