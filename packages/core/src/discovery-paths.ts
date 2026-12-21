import { DiscoveryFilePath } from './enums/discovery-file-path.enum.js';

export const WELL_KNOWN_DISCOVERY_PREFIX: `/${string}` =
  DiscoveryFilePath.WellKnownPrefix;

export const SITEMAP_PATH: string = DiscoveryFilePath.Sitemap;

export const ROOT_DISCOVERY_FILE_PATHS: readonly `/${string}`[] = Object.values(
  DiscoveryFilePath,
).filter((path) => path !== DiscoveryFilePath.WellKnownPrefix);
