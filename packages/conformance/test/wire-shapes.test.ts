import { describe, expect, it } from 'vitest';
import { manifestOf, receiptOf, telemetryBatchOf } from '../src/wire-shapes.js';

const EVENT = {
  eventId: 'e1',
  occurredAt: '2026-12-14T10:00:00.000Z',
  payload: {
    class: 'other',
    confidence: 'declared',
    pathTemplate: '/docs',
    representation: 'markdown',
    status: 200,
    bytes: 10,
    count: 1,
    windowSeconds: 60,
  },
};

function batchBody(event: unknown): string {
  return JSON.stringify({ adapterVersion: 'node/1.0.0+x', events: [event] });
}

describe('wire shapes', () => {
  it('reads a well-formed telemetry batch', () => {
    expect(telemetryBatchOf({ body: batchBody(EVENT) }).events).toHaveLength(1);
  });

  it('names the field path and the expected type of a malformed field', () => {
    const body = batchBody({
      ...EVENT,
      payload: { ...EVENT.payload, count: '1' },
    });

    expect(() => telemetryBatchOf({ body })).toThrow(
      'batch.events[0].payload.count: expected an integer, got "1"',
    );
  });

  it('rejects a payload key the collector does not know', () => {
    const body = batchBody({
      ...EVENT,
      payload: { ...EVENT.payload, ip: 'x' },
    });

    expect(() => telemetryBatchOf({ body })).toThrow(
      'batch.events[0].payload: expected only its known keys, got ["ip"]',
    );
  });

  it('never coerces a missing object to an empty one', () => {
    expect(() => receiptOf({ body: 'null' })).toThrow(
      'receipt: expected an object, got null',
    );

    expect(() => manifestOf({ body: '{"files":[]}' })).toThrow(
      'manifest.contractVersion: expected a string',
    );
  });
});
