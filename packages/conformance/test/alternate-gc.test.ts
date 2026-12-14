import { createServer, type Server } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createEdgeHandler } from '@axgrade/edge-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INSTALLATION, KEY, LOOPBACK, SITE_URL } from '../src/defaults.js';
import { manifestFor } from '../src/fixture-text.js';
import { portOf } from '../src/server-port.js';

const PAGE = '<h1>origin page</h1>';
const VISITS = 50;

// Constraint: exposes V8's gc() at runtime so the test can force the collection that cancelled bodies.
setFlagsFromString('--expose-gc');

const gc: unknown = runInNewContext('gc');

function isCollector(candidate: unknown): candidate is () => void {
  return typeof candidate === 'function';
}

function collectGarbage(): void {
  if (!isCollector(gc)) {
    throw new Error('V8 did not expose gc()');
  }

  gc();
}

const origin: Server = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html');
  response.end(PAGE);
});

function originUrl(): string {
  return `http://${LOOPBACK}:${String(portOf(origin))}`;
}

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    origin.listen(0, '127.0.0.1', resolve);
  });
});

afterAll(() => {
  origin.close();
});

// Workaround: undici cancels an unlocked body when its Response is garbage-collected; the core pipes the origin body to lock it.
describe('core: html with the Link alternate', () => {
  it('keeps the origin body readable after garbage collection', async () => {
    const handler = createEdgeHandler({
      key: KEY,
      runtime: 'conformance-core',
      version: '0.0.0',
      build: '0'.repeat(64),
      // Order: every gateway call answers the manifest; html requests make no other call.
      fetch: () =>
        Promise.resolve(Response.json(manifestFor(INSTALLATION.own, SITE_URL))),
    });

    const next = () => fetch(originUrl());

    const answers = await Promise.all(
      Array.from({ length: VISITS }, (_unused, index) =>
        handler.handle(new Request(`${SITE_URL}/docs/${String(index)}`), {
          next,
        }),
      ),
    );

    collectGarbage();
    await delay(50);
    collectGarbage();

    const pages = await Promise.all(answers.map((answer) => answer.text()));

    expect(pages).toEqual(Array.from({ length: VISITS }, () => PAGE));
  });
});
