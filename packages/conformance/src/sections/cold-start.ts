import { describe, expect, it } from 'vitest';
import { DISCOVERY_FILE, HEADER } from '../contract.js';
import { WARM_UP_PATH } from '../defaults.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { OptedInAgent } from '../enums/opted-in-agent.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import { SLOW_MANIFEST_MS } from '../gateway-server.js';
import { assistantHtmlRequest, htmlRequest } from '../visitor-requests.js';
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
  // waits for a slow manifest, and so does a user's assistant, whose opt-in only the manifest tells; a person's page
  // never does.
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

    it("serves the first request of a user's assistant with the markdown it is opted in to", async () => {
      gateway.serveManifest({
        classifiedAgentOptIn: [AgentClass.AssistantUser],
      });

      gateway.fail(GatewayFault.SlowManifest);

      const response = await adapter.send(
        assistantHtmlRequest(OptedInAgent.Path),
      );

      expect(response.headers.get(HEADER.contentType)).toBe(
        OptedInAgent.ContentType,
      );
    });

    for (const fault of [GatewayFault.Down, GatewayFault.Slow]) {
      it(`answers an assistant with the page of the site itself when the manifest never comes: ${fault}`, async () => {
        gateway.fail(fault);

        await checks.passesThrough([assistantHtmlRequest(OptedInAgent.Path)]);
      });
    }

    it("passes a person's first page through without waiting for the manifest", async () => {
      gateway.fail(GatewayFault.SlowManifest);

      const startedAt = performance.now();

      await checks.passesThrough([htmlRequest(WARM_UP_PATH)]);

      expect(performance.now() - startedAt).toBeLessThan(SLOW_MANIFEST_MS);
    });
  });
}
