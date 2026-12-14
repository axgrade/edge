import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { NextResponse } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axgradeDiscoveryRoute } from '../src/index.js';
import { SITE } from './support/fixtures.js';
import { NextServer } from './support/next-server.js';

const PAGE = '<h1>origin page</h1>';
const VISITS = 20;
const realFetch = globalThis.fetch;

// Constraint: exposes V8's gc() at runtime so the test can force the collection that caused the flake.
setFlagsFromString('--expose-gc');

const collectGarbage = async (): Promise<void> => {
  runInNewContext('gc()');
  await new Promise((resolve) => setTimeout(resolve, 50));
  runInNewContext('gc()');
};

const originPage = (): Promise<Response> => {
  // Constraint: a data: URL goes through Node's real fetch, whose Responses carry the body finalizer.
  return realFetch(`data:text/html,${encodeURIComponent(PAGE)}`);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Next server model', () => {
  it('keeps every route body readable after garbage collection', async () => {
    vi.stubGlobal('fetch', originPage);

    const server = new NextServer({
      middleware: () => NextResponse.next(),
      originUrl: SITE,
      configuredHeaders: [],
      discoveryRoute: axgradeDiscoveryRoute({}),
    });

    const answers = await Promise.all(
      Array.from({ length: VISITS }, (_unused, index) =>
        server.fetch(new Request(`${SITE}/docs/${String(index)}`)),
      ),
    );

    await collectGarbage();

    const pages = await Promise.all(answers.map((answer) => answer.text()));

    expect(pages).toEqual(Array.from({ length: VISITS }, () => PAGE));
  });
});
