import { describe, expect, it } from 'vitest';
import { MANIFEST_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  MARKDOWN,
  markdownRequest,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
  UNKNOWN_MAJOR_MANIFEST,
  ORIGIN_HTML,
} from './support/fixtures.js';

describe('manifest lifetime', () => {
  it('reuses the manifest while it is younger than ttlSeconds', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/docs/a'));
    harness.clock.advance(299 * SECOND_MS);

    await harness.serve(siteRequest('/docs/b'));

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('serves a stale manifest and refreshes it once in the background', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/docs/a'));
    harness.clock.advance(301 * SECOND_MS);

    const [first] = await Promise.all([
      harness.serve(markdownRequest('/docs/a')),
      harness.serve(markdownRequest('/docs/b')),
    ]);

    await settle(harness);

    expect(await first.text()).toBe(MARKDOWN);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(2);
  });

  it('fetches the manifest once for concurrent cold requests', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await Promise.all([
      harness.serve(siteRequest('/docs/a')),
      harness.serve(siteRequest('/docs/b')),
      harness.serve(siteRequest('/docs/c')),
    ]);

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('passes through once the manifest is older than ttl + stale window and the refresh fails', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/docs/a'));
    gateway.answerWithStatus(MANIFEST_PATH, 500);
    harness.clock.advance(901 * SECOND_MS);

    const response = await harness.serve(markdownRequest('/docs/a'));

    await expectOriginAnswer(response);
    expect(response.headers.get('link')).toBeNull();
  });

  it('drops the manifest when a refresh returns an unknown contract major', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/docs/a'));

    gateway.serveManifest(UNKNOWN_MAJOR_MANIFEST);

    harness.clock.advance(301 * SECOND_MS);
    await harness.serve(siteRequest('/docs/a'));
    await settle(harness);

    const response = await harness.serve(markdownRequest('/docs/a'));

    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
