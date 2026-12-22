import { describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import { SITE_PROBE_PREFIX } from '../contract.js';
import {
  GENERATION,
  INSTALLATION,
  NEAR_MISS_PATHS,
  OTHER_KEY,
  PAGE,
  PROBE_NONCE,
  SLOW_TEST_TIMEOUT_MS,
  WARM_UP_PATH,
  representationFailurePage,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { waitForManifestExpiry } from '../manifest-expiry.js';
import { untilVisitsSent } from '../visit-batches.js';
import {
  htmlRequest,
  markdownAndTwin,
  markdownRequest,
  signedRequest,
  telemetryVisits,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

const PRIVATE_PATH = `${PAGE.telemetry}-private`;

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

      await adapter.prepareManifest();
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

      await adapter.prepareManifest();

      await adapter.sendAll([
        markdownRequest(path),
        htmlRequest(path),
        htmlRequest(`${SITE_PROBE_PREFIX}${PROBE_NONCE}`),
      ]);

      checks.gatewayCallsAreClean();
    });

    it('answers a Web Bot Auth signed visitor like any other and never forwards its signature to the gateway', async () => {
      const path = PAGE.leak;

      await adapter.prepareManifest();

      await checks.passesThrough(
        [signedRequest(htmlRequest(path))],
        ADDED_LINK,
      );

      await checks.servesMarkdown(signedRequest(markdownRequest(path)), {
        path,
      });

      checks.gatewayCallsAreClean();
    });

    it(
      'flushes telemetry with aggregates only, never a raw IP or User-Agent',
      async () => {
        // Order: a manifest that outlives the test, loaded before the burst, so every visit counts.
        // Constraint: WordPress never waits on an expired manifest and refreshes it via WP-Cron, so it must outlive the test's timeout.
        gateway.serveManifest({
          ttlSeconds: (SLOW_TEST_TIMEOUT_MS * 2) / 1000,
        });

        await adapter.prepareManifest();
        await checks.servesMarkdownAt(WARM_UP_PATH);
        await adapter.sendAll(telemetryVisits(PRIVATE_PATH));

        // Order: hosts may flush after answering the visitor (waitUntil, fastcgi_finish_request).
        await untilVisitsSent(gatewayServer, PRIVATE_PATH);

        checks.gatewayCallsAreClean();
      },
      SLOW_TEST_TIMEOUT_MS * 2,
    );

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

      await adapter.prepareManifest();
      await checks.servesMarkdownAt(path);
      gateway.serveManifest({ generationId: GENERATION.next });
      await waitForManifestExpiry();
      await adapter.prepareManifest();

      await checks.servesMarkdownAt(path, { generationId: GENERATION.next });
    });

    if (startsTwoInstallations) {
      it('never shares cached representations between two installations (P14)', async () => {
        const path = PAGE.separateInstallations;

        await checks.servesMarkdownAt(path);

        await checks.servesMarkdownAt(path, {
          installationId: INSTALLATION.other,
          key: OTHER_KEY,
        });
      });
    }

    it('matches approved paths exactly, never by a looser prefix or by case (P04)', async () => {
      await adapter.prepareManifest();
      await checks.passesThrough(NEAR_MISS_PATHS.flatMap(markdownAndTwin));

      expect(gatewayServer.representationHashesAsked()).toEqual([]);
    });
  });
}
