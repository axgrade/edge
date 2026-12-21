import { DiscoveryFilePath } from './enums/discovery-file-path.enum.js';
import { HeadLinkRelation } from './enums/head-link-relation.enum.js';
import { HomeLinkRelation } from './enums/home-link-relation.enum.js';

export const WELL_KNOWN_DISCOVERY_PREFIX: `/${string}` =
  DiscoveryFilePath.WellKnownPrefix;

export const SITEMAP_PATH: string = DiscoveryFilePath.Sitemap;
export const MCP_PATH: string = DiscoveryFilePath.Mcp;

export const ROOT_DISCOVERY_FILE_PATHS: readonly `/${string}`[] = Object.values(
  DiscoveryFilePath,
).filter((path) => !path.startsWith(DiscoveryFilePath.WellKnownPrefix));

// Constraint: the home links each of these files the manifest serves; /index.md is linked as the markdown alternate.
export const HOME_LINKED_FILES: ReadonlyMap<string, HomeLinkRelation> = new Map(
  [
    [DiscoveryFilePath.Sitemap, HomeLinkRelation.Sitemap],
    [DiscoveryFilePath.OpenApi, HomeLinkRelation.ServiceDesc],
    [DiscoveryFilePath.ApiCatalog, HomeLinkRelation.ApiCatalog],
    [DiscoveryFilePath.Ard, HomeLinkRelation.Ard],
  ],
);

// Constraint: a page whose markdown twin is announced also names these files in its <head> when the manifest serves them.
export const HEAD_LINKED_FILES: ReadonlyMap<string, HeadLinkRelation> = new Map(
  [
    [DiscoveryFilePath.LlmsTxt, HeadLinkRelation.DescribedBy],
    [DiscoveryFilePath.McpServerCard, HeadLinkRelation.Mcp],
  ],
);
