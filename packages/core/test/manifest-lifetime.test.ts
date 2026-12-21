import { afterEach, describe, expect, it, vi } from 'vitest';
import { GATEWAY_URL, MANIFEST_PATH } from './support/fake-gateway.js';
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

  describe('cold start with a slow gateway', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function slowManifest() {
      const gateway = servingGateway();
      let open = (): void => undefined;

      gateway.answerWith(MANIFEST_PATH, async () => {
        await new Promise<void>((resolve) => {
          open = resolve;
        });

        return servingGateway().fetch(`${GATEWAY_URL}${MANIFEST_PATH}`);
      });

      return {
        gateway,
        release: () => {
          open();
        },
      };
    }

    it('passes a page through after manifestWaitMs, without the alternate, and keeps refreshing', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const { gateway } = slowManifest();
      const harness = createHarness(gateway);

      const serving = harness.serve(siteRequest('/docs/a'));

      await vi.advanceTimersByTimeAsync(300);

      const response = await serving;

      expect(await response.text()).toBe(ORIGIN_HTML);
      expect(response.headers.get('link')).toBeNull();
      expect(harness.pending).toHaveLength(1);
    });

    it('waits up to discoveryTimeoutMs for a request only agents make, and serves it once the manifest arrives', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const { gateway, release } = slowManifest();
      const harness = createHarness(gateway);

      const serving = harness.serve(markdownRequest('/docs/a'));

      await vi.advanceTimersByTimeAsync(800);
      release();

      expect(await (await serving).text()).toBe(MARKDOWN);
    });

    it('clears the wait timer once the manifest arrives first', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

      const harness = createHarness(servingGateway());

      await harness.serve(siteRequest('/docs/a'));

      expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps refreshing after the wait, so the next request is served', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const { gateway, release } = slowManifest();
      const harness = createHarness(gateway);

      const first = harness.serve(markdownRequest('/docs/a'));

      await vi.advanceTimersByTimeAsync(1500);

      expect(await (await first).text()).toBe(ORIGIN_HTML);

      release();
      await settle(harness);

      const second = await harness.serve(markdownRequest('/docs/a'));

      expect(await second.text()).toBe(MARKDOWN);
    });
  });
});
