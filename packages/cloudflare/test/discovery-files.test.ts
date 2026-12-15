import { describe, expect, it } from 'vitest';
import { LLMS_PATH, LLMS_TEXT, ORIGIN_HTML } from './support/fixtures.js';
import { createWorkerHarness, siteRequest } from './support/worker-harness.js';

describe('discovery files', () => {
  it('serves a manifest file when the origin answers 404', async () => {
    const harness = createWorkerHarness();

    harness.network.answerFromOrigin(() =>
      Promise.resolve(new Response('not found', { status: 404 })),
    );

    const response = await harness.serve(siteRequest(LLMS_PATH));

    expect(response.status).toBe(200);

    expect(response.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8',
    );

    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe(LLMS_TEXT);
    expect(harness.network.receivedByOrigin()).toHaveLength(1);
  });

  it('lets the origin win when it has its own file', async () => {
    const harness = createWorkerHarness();

    const response = await harness.serve(siteRequest(LLMS_PATH));

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('fetches the public file URL without the edge key', async () => {
    const harness = createWorkerHarness();

    harness.network.answerFromOrigin(() =>
      Promise.resolve(new Response('not found', { status: 404 })),
    );

    await harness.serve(siteRequest(LLMS_PATH));

    const [file] = harness.network
      .receivedByGateway()
      .filter((request) => request.url.endsWith(LLMS_PATH));

    expect(file?.headers.has('authorization')).toBe(false);
  });
});
