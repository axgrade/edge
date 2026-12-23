import { beforeEach, describe, expect, it } from 'vitest';
import { DISCOVERY_CSP, DISCOVERY_FILE, HEADER, NOSNIFF } from '../contract.js';
import { EMPTY_TEXT, SLOW_TEST_TIMEOUT_MS, WARM_UP_PATH } from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { ScannerUserAgent } from '../enums/scanner-user-agent.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import {
  agentMarkdownRequest,
  headRequest,
  htmlRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

const { path: LLMS_PATH, fileName, contentType } = DISCOVERY_FILE.llmsTxt;
const NEAR_MISS_USER_AGENT = 'NotAxGradeBot/1.0 (about axgrade)';

export function describeLlmsTxt({
  gateway,
  adapter,
  checks,
}: ConformanceSuite): void {
  // Constraint: the fixture origin serves its own llms.txt with 200; ours replaces it, and it is the fallback.
  describe('llms.txt of a site that has its own', () => {
    beforeEach(() => adapter.prepareManifest());

    it('serves ours, as data, in place of the one of the site', async () => {
      const response = await adapter.send(htmlRequest(LLMS_PATH));

      expect(response.status).toBe(200);
      expect(response.headers.get(HEADER.contentType)).toBe(contentType);
      expect(response.headers.get(HEADER.contentTypeOptions)).toBe(NOSNIFF);

      expect(response.headers.get(HEADER.contentSecurityPolicy)).toBe(
        DISCOVERY_CSP,
      );

      expect(await response.text()).toBe(discoveryFileBody(fileName));
    });

    it('answers HEAD with our headers and no body', async () => {
      const response = await adapter.send(headRequest(LLMS_PATH));

      expect(response.status).toBe(200);
      expect(response.headers.get(HEADER.contentType)).toBe(contentType);
      expect(await response.text()).toBe(EMPTY_TEXT);
    });

    for (const fault of [
      GatewayFault.Down,
      GatewayFault.Slow,
      GatewayFault.DiscoveryFileError,
    ]) {
      it(
        `falls back to the one of the site, byte for byte, when ours cannot be fetched: ${fault}`,
        async () => {
          await checks.servesMarkdownAt(WARM_UP_PATH);
          gateway.fail(fault);

          await checks.passesThrough([htmlRequest(LLMS_PATH)]);
        },
        SLOW_TEST_TIMEOUT_MS,
      );
    }

    for (const userAgent of Object.values(ScannerUserAgent)) {
      it(`lets the AxGrade scan read the one of the site: ${userAgent}`, async () => {
        await checks.passesThrough([
          agentMarkdownRequest(LLMS_PATH, userAgent),
        ]);
      });
    }

    it('serves ours to a User-Agent that only mentions AxGrade', async () => {
      const response = await adapter.send(
        agentMarkdownRequest(LLMS_PATH, NEAR_MISS_USER_AGENT),
      );

      expect(await response.text()).toBe(discoveryFileBody(fileName));
    });
  });
}
