import { describe, expect, it } from 'vitest';
import { AgentClass } from '../src/enums/agent-class.enum.js';
import { AgentLevel } from '../src/enums/agent-level.enum.js';
import { RepresentationFormat } from '../src/enums/representation-format.enum.js';
import { VisitOutcome } from '../src/enums/visit-outcome.enum.js';
import { GatewayClient } from '../src/gateway-client.js';
import { resolveConfig } from '../src/options.js';
import {
  type AgentVisitCount,
  VisitTelemetry,
} from '../src/visit-telemetry.js';
import { type Negotiation } from '../src/web/negotiate.js';
import { TELEMETRY_PATH } from './support/fake-gateway.js';
import {
  contextWith,
  createHarness,
  markdownRequest,
  MINUTE_MS,
  servingGateway,
  settle,
  siteRequest,
  testOptions,
} from './support/fixtures.js';

const PATH_HASH = /^[0-9a-f]{64}$/;

describe('telemetry', () => {
  it('aggregates agent visits and sends them in one batch once a minute has passed', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    await harness.serve(markdownRequest('/docs/a'));
    await settle(harness);
    const batchesBeforeTheMinute = gateway.telemetryBatches().length;

    harness.clock.advance(MINUTE_MS);

    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    const events = gateway.telemetryBatches().flatMap((batch) => batch.events);

    expect(batchesBeforeTheMinute).toBe(0);
    expect(gateway.telemetryBatches()).toHaveLength(1);

    expect(events.map((event) => [event.outcome, event.count])).toEqual([
      ['served', 1],
      ['cached', 1],
    ]);

    expect(events[0]).toMatchObject({
      type: 'agent.visit',
      minute: '2026-12-14T12:00',
      agentClass: AgentClass.Unclassified,
      level: AgentLevel.None,
      format: RepresentationFormat.Markdown,
    } satisfies Partial<AgentVisitCount>);

    expect(events[0]?.pathHash).toMatch(PATH_HASH);
  });

  it('records a declared crawler reading html but not a plain browser', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(
      siteRequest('/docs/a', {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2)' },
      }),
    );

    await harness.serve(
      siteRequest('/docs/a', {
        headers: { 'user-agent': 'Mozilla/5.0 Safari' },
      }),
    );

    harness.clock.advance(MINUTE_MS);

    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    const events = gateway.telemetryBatches().flatMap((batch) => batch.events);

    expect(
      events.map((event) => [event.agentClass, event.level, event.format]),
    ).toEqual([['training_crawler', 'declared', 'html']]);
  });

  it('sends no raw IP or User-Agent', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(
      markdownRequest('/docs/a', {
        headers: {
          'user-agent': 'ClaudeBot/1.0 unique-ua-marker',
          'x-forwarded-for': '198.51.100.9',
        },
      }),
    );

    harness.clock.advance(MINUTE_MS);

    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    const sent = JSON.stringify(gateway.telemetryBatches());

    expect(gateway.telemetryBatches()).toHaveLength(1);
    expect(sent).not.toContain('unique-ua-marker');
    expect(sent).not.toContain('ClaudeBot');
    expect(sent).not.toContain('198.51.100.9');
  });

  it('drops a batch the gateway rejects and never resends it', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(TELEMETRY_PATH, 500);
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest('/cart'));
    await settle(harness);
    gateway.acceptTelemetry();
    harness.clock.advance(MINUTE_MS);

    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    expect(gateway.telemetryBatches()).toHaveLength(0);
  });

  it('returns the response without waiting for the flush', async () => {
    const gateway = servingGateway();

    gateway.answerWith(
      TELEMETRY_PATH,
      () => new Promise<Response>(() => undefined),
    );

    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    harness.clock.advance(MINUTE_MS);

    const response = await harness.serve(siteRequest('/cart'));

    expect(response.status).toBe(200);
    expect(harness.pending).toHaveLength(1);
  });
});

describe('VisitTelemetry', () => {
  it('drops new aggregates once full and keeps counting the existing ones', async () => {
    const gateway = servingGateway();

    const config = {
      ...resolveConfig(testOptions(gateway)),
      maxVisitAggregates: 1,
      flushIntervalMs: 0,
    };

    const telemetry = new VisitTelemetry({
      config,
      gateway: new GatewayClient(config),
    });

    const negotiation: Negotiation = {
      htmlPath: '/docs/a',
      pathHash: 'a',
      format: RepresentationFormat.Markdown,
      classification: {
        agentClass: AgentClass.SearchCrawler,
        level: AgentLevel.Declared,
      },
    };

    telemetry.record(negotiation, VisitOutcome.Served);
    telemetry.record(negotiation, VisitOutcome.Served);
    telemetry.record({ ...negotiation, pathHash: 'b' }, VisitOutcome.Served);

    telemetry.flushAfter(contextWith(new Response()));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const events = gateway.telemetryBatches().flatMap((batch) => batch.events);

    expect(events.map((event) => [event.pathHash, event.count])).toEqual([
      ['a', 2],
    ]);
  });
});
