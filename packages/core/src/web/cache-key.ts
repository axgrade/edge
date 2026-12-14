import { CACHE_KEY_SEPARATOR, type EdgeManifest } from '../contract.js';
import { RepresentationFormat } from '../enums/representation-format.enum.js';

export interface CacheKeyInput {
  manifest: EdgeManifest;
  host: string;
  htmlPath: string;
}

export function cacheKeyOf({
  manifest,
  host,
  htmlPath,
}: CacheKeyInput): string {
  // Constraint: ADR-287 §6 — tenant and generation in the key, so no cross-tenant or stale hit.
  return compositeKey([
    manifest.installationId,
    host,
    htmlPath,
    manifest.generationId,
    RepresentationFormat.Markdown,
  ]);
}

export function compositeKey(parts: readonly string[]): string {
  return parts.join(CACHE_KEY_SEPARATOR);
}
