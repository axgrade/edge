import { describe, expect, it } from 'vitest';
import { type FakeGateway, TELEMETRY_PATH } from './support/fake-gateway.js';
import { contextWith, servingGateway } from './support/fixtures.js';
import {
  flush,
  type TelemetryUnderTest,
  telemetryFor,
  visitTo,
} from './support/telemetry-harness.js';

// Constraint: the flush helper advances one minute; one more minute reaches the 120 s Retry-After.
const CAP = 1000;

function record(underTest: TelemetryUnderTest, path: string): void {
  underTest.telemetry.afterResponse({
    visit: visitTo(path),
    status: 200,
    context: contextWith(new Response()),
  });
}

function eventIdsSent(gateway: FakeGateway): string[][] {
  return gateway
    .telemetryBatches()
    .map(({ events }) => events.map(({ eventId }) => eventId));
}

function failTelemetry(gateway: FakeGateway, status: number): void {
  gateway.answerWith(TELEMETRY_PATH, async (request) => {
    await gateway.keepTelemetryBody(request);

    return new Response('no', { status, headers: { 'retry-after': '120' } });
  });
}

describe('telemetry retry (ADR-380 billing)', () => {
  it('resends a batch lost to a network error once, with the same eventIds, next to the new events', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, CAP);

    gateway.goDown();
    record(underTest, '/docs/a');
    await flush(underTest);
    gateway.comeBack();
    record(underTest, '/docs/b');
    await flush(underTest);

    const [batch] = gateway.telemetryBatches();

    expect(batch?.events.map(({ payload }) => payload.pathTemplate)).toEqual([
      '/docs/a',
      '/docs/b',
    ]);
  });

  it('drops the events after the second failure', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, CAP);

    failTelemetry(gateway, 503);
    record(underTest, '/docs/a');
    await flush(underTest);
    underTest.clock.advance(60_000);
    record(underTest, '/docs/b');
    await flush(underTest);
    underTest.clock.advance(60_000);
    gateway.acceptTelemetry();
    record(underTest, '/docs/c');
    await flush(underTest);

    const [first, retry, last] = eventIdsSent(gateway);

    expect(retry?.[0]).toBe(first?.[0]);
    expect(last?.[0]).toBe(retry?.[1]);
    expect(last).not.toContain(first?.[0]);
  });

  it('drops a batch refused with a 4xx other than 429 immediately', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, CAP);

    failTelemetry(gateway, 403);
    record(underTest, '/docs/a');
    await flush(underTest);
    gateway.acceptTelemetry();
    record(underTest, '/docs/b');
    await flush(underTest);

    expect(eventIdsSent(gateway).at(-1)).toHaveLength(1);
  });

  it('honours Retry-After on a 429 before flushing again', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, CAP);

    failTelemetry(gateway, 429);
    record(underTest, '/docs/a');
    await flush(underTest);
    gateway.acceptTelemetry();
    record(underTest, '/docs/b');
    await flush(underTest);
    const batchesDuringRetryAfter = gateway.telemetryBatches().length;

    record(underTest, '/docs/c');
    await flush(underTest);

    expect(batchesDuringRetryAfter).toBe(1);
    expect(eventIdsSent(gateway).at(-1)).toHaveLength(3);
  });

  it('keeps the buffer cap by dropping the oldest retried events first', async () => {
    const gateway = servingGateway();
    const underTest = telemetryFor(gateway, 2);

    gateway.goDown();
    record(underTest, '/docs/a');
    record(underTest, '/docs/b');
    await flush(underTest);
    gateway.comeBack();
    record(underTest, '/docs/c');
    await flush(underTest);

    const [batch] = gateway.telemetryBatches();

    expect(batch?.events.map(({ payload }) => payload.pathTemplate)).toEqual([
      '/docs/b',
      '/docs/c',
    ]);
  });
});
