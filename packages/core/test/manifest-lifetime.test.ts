import { describe, expect, it } from 'vitest';
import { MANIFEST_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  ORIGIN_HTML,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

function manifestCalls(paths: readonly string[]): number {
  return paths.filter((path) => path === MANIFEST_PATH).length;
}

describe('manifest lifetime', () => {
  it('reuses the manifest while it is younger than ttlSeconds', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    harness.clock.advance(299 * SECOND_MS);

    await harness.handler.handle(siteRequest('/docs/b'), harness.context);

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('serves a stale manifest and refreshes it once in the background', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    harness.clock.advance(301 * SECOND_MS);

    const [first] = await Promise.all([
      harness.handler.handle(markdownRequest('/docs/a'), harness.context),
      harness.handler.handle(markdownRequest('/docs/b'), harness.context),
    ]);

    await settle(harness);

    expect(await first.text()).toBe(MARKDOWN);
    expect(manifestCalls(gateway.calledPaths())).toBe(2);
  });

  it('fetches the manifest once for concurrent cold requests', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await Promise.all([
      harness.handler.handle(siteRequest('/docs/a'), harness.context),
      harness.handler.handle(siteRequest('/docs/b'), harness.context),
      harness.handler.handle(siteRequest('/docs/c'), harness.context),
    ]);

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('passes through once the manifest is older than ttl + stale window and the refresh fails', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    gateway.answerWithStatus(MANIFEST_PATH, 500);
    harness.clock.advance(901 * SECOND_MS);

    const response = await harness.handler.handle(
      markdownRequest('/docs/a'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(response.headers.get('link')).toBeNull();
  });

  it('drops the manifest when a refresh returns an unknown contract major', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(siteRequest('/docs/a'), harness.context);

    gateway.serveManifest(
      manifestFixture({ contractVersion: 'edge-manifest/2' }),
    );

    harness.clock.advance(301 * SECOND_MS);
    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    await settle(harness);

    const response = await harness.handler.handle(
      markdownRequest('/docs/a'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
