import { describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import { GATEWAY_PATH, SITE_PROBE_PREFIX } from '../contract.js';
import {
  GENERATION,
  INSTALLATION,
  NEAR_MISS_PATHS,
  ORIGIN_PATH,
  OTHER_CREDENTIAL,
  PAGE,
  representationFailurePage,
  PROBE_NONCE,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { waitForManifestExpiry } from '../manifest-expiry.js';
import {
  htmlRequest,
  markdownAndTwin,
  markdownRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeSecurity({
  gateway,
  gatewayServer,
  adapter,
  checks,
  startsTwoInstallations,
}: ConformanceSuite): void {
  const itRejectsForeignAnswer = (title: string, fault: GatewayFault): void => {
    it(title, async () => {
      const visitors = [markdownRequest(representationFailurePage(fault))];

      gateway.fail(fault);
      await checks.passesThrough(visitors, ADDED_LINK);
      // Order: with the gateway down, only a wrongly cached foreign answer could still be served.
      gateway.fail(GatewayFault.Down);

      await checks.passesThrough(visitors, ADDED_LINK);
    });
  };

  describe('security', () => {
    it('sends no visitor cookie, Authorization, User-Agent or IP to the gateway', async () => {
      const path = PAGE.leak;

      await adapter.sendAll([
        markdownRequest(path),
        htmlRequest(path),
        htmlRequest(`${SITE_PROBE_PREFIX}${PROBE_NONCE}`),
      ]);

      checks.gatewayCallsAreClean();
    });

    itRejectsForeignAnswer(
      'never serves or caches a representation from another tenant',
      GatewayFault.ForeignTenant,
    );

    itRejectsForeignAnswer(
      'never serves or caches a representation from another generation',
      GatewayFault.ForeignGeneration,
    );

    it('never serves an entry cached for an older generation', async () => {
      const path = PAGE.newGeneration;

      await checks.servesMarkdownAt(path);
      gateway.serveManifest({ generationId: GENERATION.next });
      await waitForManifestExpiry();

      await checks.servesMarkdownAt(path, { generationId: GENERATION.next });
    });

    if (startsTwoInstallations) {
      it('never shares cached representations between two installations (P05)', async () => {
        const path = PAGE.separateInstallations;

        await checks.servesMarkdownAt(path);

        await checks.servesMarkdownAt(path, {
          installationId: INSTALLATION.other,
          credential: OTHER_CREDENTIAL,
        });
      });
    }

    it('matches approved paths exactly, never by a looser prefix or by case (P04)', async () => {
      await checks.passesThrough(NEAR_MISS_PATHS.flatMap(markdownAndTwin));

      expect(gatewayServer.callsTo(GATEWAY_PATH.representation)).toEqual([]);
    });

    it('never routes around the origin firewall (P14)', async () => {
      await checks.passesThrough(markdownAndTwin(ORIGIN_PATH.firewalled));

      expect(gatewayServer.callsTo(GATEWAY_PATH.representation)).toEqual([]);
    });
  });
}
