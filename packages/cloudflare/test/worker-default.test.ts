import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';
import { FakeNetwork } from './support/fake-network.js';
import { DOCS_PATH, MARKDOWN } from './support/fixtures.js';
import { MemoryCacheApi } from './support/memory-cache-api.js';
import { ENV, markdownRequest } from './support/worker-harness.js';

describe('default Worker export', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('caches representations in its own named cache, not the zone cache', async () => {
    const network = new FakeNetwork();
    const cache = new MemoryCacheApi();
    const open = vi.fn(() => Promise.resolve(cache));

    vi.stubGlobal('fetch', network.fetch);
    vi.stubGlobal('caches', { open });

    const response = await worker.fetch(markdownRequest(DOCS_PATH), ENV, {
      waitUntil: () => undefined,
    });

    expect(await response.text()).toBe(MARKDOWN);
    expect(open).toHaveBeenCalledExactlyOnceWith('axgrade-representations');
    expect(cache.urls()).toHaveLength(1);
  });
});
