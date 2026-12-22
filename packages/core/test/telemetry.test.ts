import { describe, expect, it } from 'vitest';
import { AgentClass } from '../src/enums/agent-class.enum.js';
import { AgentLevel } from '../src/enums/agent-level.enum.js';
import { AgentVisitRepresentation } from '../src/enums/agent-visit-representation.enum.js';
import { TELEMETRY_PATH } from './support/fake-gateway.js';
import {
  contextWith,
  createHarness,
  markdownRequest,
  MARKDOWN,
  MINUTE_MS,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';
import { flush, telemetryFor, visitTo } from './support/telemetry-harness.js';

const BATCH_LIMIT = 500;
const MAX_EVENT_ID_LENGTH = 83;

// Constraint: the core's flushDelayMs; a visit this long after a burst starts the next one.
const BURST_DELAY_MS = 5000;

describe('telemetry', () => {
  it('aggregates a burst of agent visits by minute, path template, class, representation and status, and posts one batch shortly after it, without waiting for a later request', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    await harness.serve(markdownRequest('/docs/a'));
    // Order: the burst's delay passes; no later request reaches this instance.
    await settle(harness);

    const batches = gateway.telemetryBatches();
    const [batch] = batches;

    expect(batches).toHaveLength(1);

    expect(batch).toMatchObject({
      adapterVersion: 'test/1.2.3+abc123',
      events: [
        {
          occurredAt: '2026-12-14T12:00:00.000Z',
          payload: {
            class: AgentClass.Other,
            confidence: AgentLevel.Declared,
            pathTemplate: '/docs/a',
            representation: AgentVisitRepresentation.Markdown,
            status: 200,
            bytes: 2 * new TextEncoder().encode(MARKDOWN).byteLength,
            count: 2,
            windowSeconds: 60,
          },
        },
      ],
    });

    expect(batch?.events[0]?.eventId).toMatch(/^[\da-f]{64}$/);
  });

  it('starts a new burst, and a new batch, for a visit after the last burst was sent', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    await settle(harness);
    harness.clock.advance(BURST_DELAY_MS);
    await harness.serve(markdownRequest('/docs/b'));
    await settle(harness);

    expect(
      gateway
        .telemetryBatches()
        .map(({ events }) => events.map(({ payload }) => payload.pathTemplate)),
    ).toEqual([['/docs/a'], ['/docs/b']]);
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

    expect(gateway.telemetryBatches()).toMatchObject([
      {
        events: [
          {
            payload: {
              class: AgentClass.TrainingCrawler,
              representation: AgentVisitRepresentation.Origin,
              status: 200,
              bytes: 0,
            },
          },
        ],
      },
    ]);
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

  it('drops a batch the gateway refuses with a 4xx and never resends it', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(TELEMETRY_PATH, 400);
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

    const pendingBefore = harness.pending.length;
    const response = await harness.serve(siteRequest('/cart'));

    expect(response.status).toBe(200);
    expect(harness.pending).toHaveLength(pendingBefore + 1);
  });
});

describe('VisitTelemetry', () => {
  it('drops new aggregates once full and keeps counting the existing ones', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, 1);
    const context = contextWith(new Response());

    underTest.telemetry.afterResponse({
      visit: visitTo('/docs/a'),
      status: 200,
      context,
    });

    underTest.telemetry.afterResponse({
      visit: visitTo('/docs/a'),
      status: 200,
      context,
    });

    underTest.telemetry.afterResponse({
      visit: visitTo('/docs/b'),
      status: 200,
      context,
    });

    await flush(underTest);

    expect(gateway.telemetryBatches()).toMatchObject([
      {
        events: [{ payload: { pathTemplate: '/docs/a', count: 2, bytes: 20 } }],
      },
    ]);
  });

  it('splits more than 500 aggregates into batches of at most 500 events', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, 1000);
    const context = contextWith(new Response());

    for (let index = 0; index < BATCH_LIMIT + 1; index += 1) {
      underTest.telemetry.afterResponse({
        visit: visitTo(`/docs/page-${String(index)}`),
        status: 200,
        context,
      });
    }

    await flush(underTest);

    expect(
      gateway.telemetryBatches().map(({ events }) => events.length),
    ).toEqual([BATCH_LIMIT, 1]);
  });

  it('gives the same aggregate a different eventId in each flush, at most 83 characters', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, 10);
    const context = contextWith(new Response());

    underTest.telemetry.afterResponse({
      visit: visitTo('/docs/a'),
      status: 200,
      context,
    });

    await flush(underTest);

    underTest.telemetry.afterResponse({
      visit: visitTo('/docs/a'),
      status: 200,
      context,
    });

    await flush(underTest);

    const eventIds = gateway
      .telemetryBatches()
      .flatMap(({ events }) => events.map(({ eventId }) => eventId));

    expect(new Set(eventIds).size).toBe(2);

    expect(
      eventIds.every((eventId) => eventId.length <= MAX_EVENT_ID_LENGTH),
    ).toBe(true);
  });
});
