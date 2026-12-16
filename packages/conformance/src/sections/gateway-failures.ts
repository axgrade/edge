import { describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import {
  GATEWAY_PATH,
  SITE_PROBE_PREFIX,
  UNKNOWN_MAJOR_CONTRACT_VERSION,
} from '../contract.js';
import {
  PAGE,
  PROBE_NONCE,
  SLOW_TEST_TIMEOUT_MS,
  WARM_UP_PATH,
  sha256Hex,
  manifestFailurePage,
  representationFailurePage,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import { waitForManifestExpiry } from '../manifest-expiry.js';
import {
  htmlRequest,
  markdownAndTwin,
  markdownRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeGatewayFailures({
  gateway,
  gatewayServer,
  adapter,
  checks,
}: ConformanceSuite): void {
  const failAfterManifestLoaded = async (
    fault: GatewayFault,
  ): Promise<void> => {
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
    gateway.fail(fault);
  };

  const itPassesThroughBeforeManifest = (
    title: string,
    fault: GatewayFault,
  ): void => {
    it(
      title,
      async () => {
        gateway.fail(fault);

        const page = manifestFailurePage(fault);

        // Constraint: agents and people alike get the site's own answer while the backend is unavailable.
        await checks.passesThrough([
          ...markdownAndTwin(page),
          htmlRequest(page),
        ]);

        await gatewayServer.untilCalls(GATEWAY_PATH.manifest, 1);
        expect(gatewayServer.callsTo(GATEWAY_PATH.manifest)).not.toEqual([]);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  };

  const itFallsBackAfterManifest = (
    title: string,
    fault: GatewayFault,
  ): void => {
    it(
      title,
      async () => {
        const page = representationFailurePage(fault);

        await failAfterManifestLoaded(fault);

        await checks.passesThrough([markdownRequest(page)], ADDED_LINK);

        expect(gatewayServer.representationHashesAsked()).toContain(
          sha256Hex(page),
        );
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  };

  describe('gateway failures before the manifest is loaded', () => {
    itPassesThroughBeforeManifest(
      'passes through, never 503, when the gateway is down',
      GatewayFault.Down,
    );

    itPassesThroughBeforeManifest(
      'passes through, never 503, when the gateway is slow',
      GatewayFault.Slow,
    );

    itPassesThroughBeforeManifest(
      'passes through, never 503, when the gateway answers garbage',
      GatewayFault.Garbage,
    );

    itPassesThroughBeforeManifest(
      'passes through, never 503, when the gateway fails with 500',
      GatewayFault.ServerError,
    );

    it('passes through when the manifest has an unknown contract major', async () => {
      gateway.serveManifest({
        contractVersion: UNKNOWN_MAJOR_CONTRACT_VERSION,
      });

      await checks.passesThrough(markdownAndTwin(PAGE.unknownMajor));

      await gatewayServer.untilCalls(GATEWAY_PATH.manifest, 1);
      expect(gatewayServer.callsTo(GATEWAY_PATH.manifest)).not.toEqual([]);
    });

    it('passes the probe through to the origin when the gateway is down', async () => {
      gateway.fail(GatewayFault.Down);

      await checks.passesThrough([
        htmlRequest(`${SITE_PROBE_PREFIX}${PROBE_NONCE}`),
      ]);
    });
  });

  describe('gateway failures after the manifest is loaded', () => {
    itFallsBackAfterManifest(
      'passes through, never 503, when the representation call meets a gateway that is down',
      GatewayFault.Down,
    );

    itFallsBackAfterManifest(
      'passes through, never 503, when the representation call meets a slow gateway',
      GatewayFault.Slow,
    );

    itFallsBackAfterManifest(
      'passes through, never 503, when the representation call gets garbage',
      GatewayFault.Garbage,
    );

    itFallsBackAfterManifest(
      'passes through, never 503, when the representation call fails with 500',
      GatewayFault.ServerError,
    );

    it('passes through once the manifest is older than ttl + stale window and cannot be refreshed', async () => {
      await failAfterManifestLoaded(GatewayFault.ManifestUnavailable);
      await waitForManifestExpiry();

      await checks.passesThrough([markdownRequest(PAGE.expired)]);
    });
  });

  describe('revoked key', () => {
    it('keeps serving markdown after the probe route answers 401, because any visitor can call the probe path', async () => {
      await adapter.prepareManifest();
      gateway.fail(GatewayFault.ProbeRejected);

      await checks.passesThrough([
        htmlRequest(`${SITE_PROBE_PREFIX}${PROBE_NONCE}`),
      ]);

      await checks.servesMarkdownAt(PAGE.afterProbe);
    });

    it('passes everything through after a 401, cached representations and the Link alternate included', async () => {
      await failAfterManifestLoaded(GatewayFault.Revoked);
      await adapter.send(markdownRequest(PAGE.afterRevocation));

      await checks.passesThrough([
        ...markdownAndTwin(WARM_UP_PATH),
        htmlRequest(WARM_UP_PATH),
      ]);

      expect(gatewayServer.representationHashesAsked()).toContain(
        sha256Hex(PAGE.afterRevocation),
      );
    });
  });
}
