import { describe, expect, it } from 'vitest';
import { GatewayClient } from '../src/gateway-client.js';
import { resolveConfig } from '../src/options.js';
import {
  type AgentVisit,
  type AgentVisitCount,
  VisitTelemetry,
} from '../src/visit-telemetry.js';
import { GATEWAY_URL, TELEMETRY_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  markdownRequest,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

const MINUTE_MS = 60_000;
const PATH_HASH = /^[0-9a-f]{64}$/;

describe('telemetry', () => {
  it('aggregates agent visits and sends them in one batch once a minute has passed', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    await settle(harness);
    const batchesBeforeTheMinute = gateway.telemetryBatches().length;

    harness.clock.advance(MINUTE_MS);

    await harness.handler.handle(siteRequest('/cart'), harness.context);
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
      agentClass: 'unclassified',
      level: 'none',
      format: 'markdown',
    } satisfies Partial<AgentVisitCount>);

    expect(events[0]?.pathHash).toMatch(PATH_HASH);
  });

  it('records a declared crawler reading html but not a plain browser', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(
      siteRequest('/docs/a', {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2)' },
      }),
      harness.context,
    );

    await harness.handler.handle(
      siteRequest('/docs/a', {
        headers: { 'user-agent': 'Mozilla/5.0 Safari' },
      }),
      harness.context,
    );

    harness.clock.advance(MINUTE_MS);

    await harness.handler.handle(siteRequest('/cart'), harness.context);
    await settle(harness);

    const events = gateway.telemetryBatches().flatMap((batch) => batch.events);

    expect(
      events.map((event) => [event.agentClass, event.level, event.format]),
    ).toEqual([['training_crawler', 'declared', 'html']]);
  });

  it('sends no raw IP or User-Agent', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/a', {
        headers: {
          'user-agent': 'ClaudeBot/1.0 unique-ua-marker',
          'x-forwarded-for': '198.51.100.9',
        },
      }),
      harness.context,
    );

    harness.clock.advance(MINUTE_MS);

    await harness.handler.handle(siteRequest('/cart'), harness.context);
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

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    harness.clock.advance(MINUTE_MS);
    await harness.handler.handle(siteRequest('/cart'), harness.context);
    await settle(harness);
    gateway.acceptTelemetry();
    harness.clock.advance(MINUTE_MS);

    await harness.handler.handle(siteRequest('/cart'), harness.context);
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

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    harness.clock.advance(MINUTE_MS);

    const response = await harness.handler.handle(
      siteRequest('/cart'),
      harness.context,
    );

    expect(response.status).toBe(200);
    expect(harness.pending).toHaveLength(1);
  });
});

describe('VisitTelemetry', () => {
  it('drops new aggregates once full and keeps counting the existing ones', async () => {
    const gateway = servingGateway();
    const config = {
      ...resolveConfig({
        gatewayUrl: GATEWAY_URL,
        credential: 'cred_secret',
        runtime: 'test',
        version: '1.2.3',
        build: 'abc123',
        fetch: gateway.fetch,
      }),
      maxVisitAggregates: 1,
      flushIntervalMs: 0,
    };
    const telemetry = new VisitTelemetry({
      config,
      gateway: new GatewayClient(config),
    });
    const visit: AgentVisit = {
      pathHash: 'a',
      agentClass: 'search_crawler',
      level: 'declared',
      format: 'markdown',
      outcome: 'served',
    };

    telemetry.record(visit);
    telemetry.record(visit);
    telemetry.record({ ...visit, pathHash: 'b' });

    telemetry.flushAfter({ next: () => Promise.reject(new Error('unused')) });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const events = gateway.telemetryBatches().flatMap((batch) => batch.events);

    expect(events.map((event) => [event.pathHash, event.count])).toEqual([
      ['a', 2],
    ]);
  });
});
