import { describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import { GATEWAY_PATH } from '../contract.js';
import { GENERATION, PAGE, WARM_UP_PATH } from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { type EdgeManifest } from '../gateway-types.js';
import { markdownAndTwin, markdownRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

// Constraint: outlives any test, so a refresh within it was not caused by the manifest's age.
const LASTING_TTL_SECONDS = 60;
// Order: each test reads its own approved page, so an adapter reached over HTTP never answers from an earlier test's cache.
const CHANGED_PATH = `${PAGE.newGeneration}-changed`;
const NOT_REFRESHED_PATH = `${PAGE.newGeneration}-not-refreshed`;
const DROPPED_PATH = `${PAGE.newGeneration}-dropped`;
const MISMATCH_PATH = `${PAGE.newGeneration}-mismatch`;

export function describeGenerationChange({
  gateway,
  gatewayServer,
  adapter,
  checks,
}: ConformanceSuite): void {
  const loadLastingManifest = async (): Promise<void> => {
    gateway.serveManifest({ ttlSeconds: LASTING_TTL_SECONDS });
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
  };

  const activateNextGeneration = (
    changes: Partial<EdgeManifest> = {},
  ): void => {
    gateway.serveManifest({
      ttlSeconds: LASTING_TTL_SECONDS,
      generationId: GENERATION.next,
      ...changes,
    });
  };

  describe('new generation at the gateway while the manifest is still fresh', () => {
    it('answers the first markdown request from the new generation', async () => {
      await loadLastingManifest();
      activateNextGeneration();

      await checks.servesMarkdownAt(CHANGED_PATH, {
        generationId: GENERATION.next,
      });
    });

    it('passes through, without a manifest download per request, while the generation still differs', async () => {
      await loadLastingManifest();
      gateway.fail(GatewayFault.ForeignGeneration);

      await checks.passesThrough(
        markdownAndTwin(`${MISMATCH_PATH}-first`),
        ADDED_LINK,
      );

      await checks.passesThrough(
        markdownAndTwin(`${MISMATCH_PATH}-second`),
        ADDED_LINK,
      );

      // Constraint: the first load, one replacement, and the WP-Cron run the plugin plans after it.
      expect(
        gatewayServer.callsTo(GATEWAY_PATH.manifest).length,
      ).toBeLessThanOrEqual(3);
    });

    it('passes through when the manifest cannot be refreshed', async () => {
      await loadLastingManifest();
      activateNextGeneration();
      gateway.fail(GatewayFault.ManifestUnavailable);

      await checks.passesThrough(
        [markdownRequest(NOT_REFRESHED_PATH)],
        ADDED_LINK,
      );
    });

    it('passes through a path the new manifest no longer approves', async () => {
      await loadLastingManifest();
      activateNextGeneration({ approvedPrefixes: [], pathHashes: [] });

      await checks.passesThrough([markdownRequest(DROPPED_PATH)]);
    });
  });
}
