import { describe, expect, it } from 'vitest';
import { DISCOVERY_FILE } from '../contract.js';
import { WARM_UP_PATH } from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import { SLOW_MANIFEST_MS } from '../gateway-server.js';
import { htmlRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeColdStart({
  gateway,
  adapter,
  checks,
  loadsManifestOnRequest,
}: ConformanceSuite): void {
  if (!loadsManifestOnRequest) {
    return;
  }

  // Constraint: a new instance has no manifest yet; a request only agents make has nothing at the origin, so it
  // waits for a slow manifest, while a person's page never does.
  describe('cold start with a slow manifest', () => {
    it('serves the first request for a discovery file the origin lacks', async () => {
      gateway.fail(GatewayFault.SlowManifest);

      const response = await adapter.send(
        htmlRequest(DISCOVERY_FILE.agentCard.path),
      );

      expect({ status: response.status, body: await response.text() }).toEqual({
        status: 200,
        body: discoveryFileBody(DISCOVERY_FILE.agentCard.fileName),
      });
    });

    it('serves the first markdown request', async () => {
      gateway.fail(GatewayFault.SlowManifest);

      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it("passes a person's first page through without waiting for the manifest", async () => {
      gateway.fail(GatewayFault.SlowManifest);

      const startedAt = performance.now();

      await checks.passesThrough([htmlRequest(WARM_UP_PATH)]);

      expect(performance.now() - startedAt).toBeLessThan(SLOW_MANIFEST_MS);
    });
  });
}
