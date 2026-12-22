import { describe, expect, it, vi } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import {
  alternateLink,
  EDGE_HEADER_VALUE,
  GATEWAY_PATH,
  HEADER,
  ISO_MINUTE,
  MARKDOWN_CONTENT_TYPE,
  PATH_TEMPLATE_SYNTAX,
  TELEMETRY_LIMITS,
  VISIT_REPRESENTATIONS,
  VISIT_WINDOW_SECONDS,
} from '../contract.js';
import {
  PAGE,
  QUOTA,
  SLOW_TEST_TIMEOUT_MS,
  WARM_UP_PATH,
} from '../defaults.js';
import { GatewayFault } from '../enums/gateway-fault.enum.js';
import {
  htmlRequest,
  markdownRequest,
  telemetryVisits,
} from '../visitor-requests.js';
import { telemetryBatchOf, type TelemetryBatch } from '../wire-shapes.js';
import { describeAgentClassification } from './agent-classification.js';
import { type ConformanceSuite } from './suite.js';

const POLL = { timeout: SLOW_TEST_TIMEOUT_MS, interval: 250 };

export function describeTelemetry(suite: ConformanceSuite): void {
  const { gateway, gatewayServer, adapter, checks } = suite;

  const batches = (): TelemetryBatch[] =>
    gatewayServer.callsTo(GATEWAY_PATH.telemetry).map(telemetryBatchOf);

  const loadLongLivedManifest = async (): Promise<void> => {
    // Order: a manifest that outlives the test, loaded before the burst, so every visit counts.
    // Constraint: WordPress never waits on an expired manifest and refreshes it via WP-Cron, so it must outlive the test's timeout.
    gateway.serveManifest({ ttlSeconds: (SLOW_TEST_TIMEOUT_MS * 2) / 1000 });
    await adapter.prepareManifest();
    await checks.servesMarkdownAt(WARM_UP_PATH);
  };

  const flushVisits = async (): Promise<void> => {
    await adapter.sendAll(telemetryVisits());

    // Order: hosts may flush after answering the visitor (waitUntil, fastcgi_finish_request), and a host may send
    // the warm-up visit in a burst flush of its own first, so wait for a batch that carries the burst.
    await vi.waitFor(() => {
      expect(
        batches()
          .flatMap(({ events }) => events)
          .some(({ payload }) =>
            payload.pathTemplate.startsWith(`${PAGE.telemetry}-`),
          ),
      ).toBe(true);
    }, POLL);
  };

  describe('telemetry batch', () => {
    it(
      'posts the agent.visit batch the collector accepts, with unique eventIds',
      async () => {
        await loadLongLivedManifest();
        await flushVisits();

        const events = batches().flatMap((batch) => batch.events);
        const eventIds = events.map(({ eventId }) => eventId);

        expect(
          batches().filter(
            ({ adapterVersion }) => !EDGE_HEADER_VALUE.test(adapterVersion),
          ),
        ).toEqual([]);

        expect(
          events.filter(
            ({ eventId, occurredAt, payload }) =>
              eventId.length === 0 ||
              eventId.length > TELEMETRY_LIMITS.maxEventIdLength ||
              !ISO_MINUTE.test(occurredAt) ||
              !PATH_TEMPLATE_SYNTAX.test(payload.pathTemplate) ||
              !VISIT_REPRESENTATIONS.includes(payload.representation) ||
              payload.windowSeconds !== VISIT_WINDOW_SECONDS,
          ),
        ).toEqual([]);

        expect(new Set(eventIds).size).toBe(eventIds.length);

        // Order: the burst arrives concurrently and the warm-up visit counts toward the threshold,
        // so one burst visit, any of them, waits for the next flush.
        expect(
          events.some(({ payload }) =>
            payload.pathTemplate.startsWith(`${PAGE.telemetry}-`),
          ),
        ).toBe(true);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });

  describe('telemetry collector failures', () => {
    it(
      'keeps serving markdown and the original pages while the collector fails',
      async () => {
        await loadLongLivedManifest();
        gateway.fail(GatewayFault.TelemetryError);

        // Order: the burst triggers a flush that the collector answers 500.
        const exchanges = await adapter.sendAll(telemetryVisits());

        await gatewayServer.untilCalls(GATEWAY_PATH.telemetry, 1);

        expect(exchanges.filter(({ response }) => !response.ok)).toEqual([]);

        await checks.servesMarkdownAt(WARM_UP_PATH);
        await checks.passesThrough([htmlRequest(WARM_UP_PATH)], ADDED_LINK);
      },
      SLOW_TEST_TIMEOUT_MS * 2,
    );
  });

  describe('step-aside when the agent answers quota is used up (ADR-380)', () => {
    it('passes markdown requests through while the manifest says the quota is exhausted, and keeps the Link alternate', async () => {
      gateway.serveManifest({ stepAside: QUOTA.exhausted });
      await adapter.prepareManifest();

      await checks.passesThrough([markdownRequest(PAGE.stepAside)]);

      const [html] = await checks.passesThrough(
        [htmlRequest(PAGE.stepAside)],
        ADDED_LINK,
      );

      expect(html?.response.headers.get(HEADER.link)).toBe(
        alternateLink(PAGE.stepAside),
      );
    });

    it(
      'passes markdown requests through once a telemetry receipt says the quota is exhausted',
      async () => {
        gateway.answerReceipts(QUOTA.exhausted);
        await loadLongLivedManifest();
        await flushVisits();

        await vi.waitFor(async () => {
          const response = await adapter.send(markdownRequest(WARM_UP_PATH));

          expect(response.headers.get(HEADER.contentType)).not.toBe(
            MARKDOWN_CONTENT_TYPE,
          );
        }, POLL);

        await checks.passesThrough([markdownRequest(PAGE.stepAside)]);
      },
      SLOW_TEST_TIMEOUT_MS * 2,
    );
  });

  describeAgentClassification(suite);
}
