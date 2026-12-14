import { describe, expect, it } from 'vitest';
import { CacheApiRepresentationCache } from '../src/cache-api-cache.js';
import { MARKDOWN } from './support/fixtures.js';
import { MemoryCacheApi } from './support/memory-cache-api.js';

const KEY = 'inst_1|shop.example|/docs/start|gen_1|markdown';

describe('Cache API representation cache', () => {
  it('returns what it stored under the same key', async () => {
    const cache = new CacheApiRepresentationCache(new MemoryCacheApi());

    await cache.put(KEY, MARKDOWN);

    expect(await cache.get(KEY)).toBe(MARKDOWN);
  });

  it('misses another tenant or generation of the same path', async () => {
    const cache = new CacheApiRepresentationCache(new MemoryCacheApi());

    await cache.put(KEY, MARKDOWN);

    expect(
      await cache.get('inst_2|shop.example|/docs/start|gen_1|markdown'),
    ).toBeUndefined();

    expect(
      await cache.get('inst_1|shop.example|/docs/start|gen_2|markdown'),
    ).toBeUndefined();
  });

  it('stores the whole key as one URL path segment with a public lifetime the Cache API keeps', async () => {
    const store = new MemoryCacheApi();
    const cache = new CacheApiRepresentationCache(store);

    await cache.put('inst_1|shop.example|/a?b#c|gen_1|markdown', MARKDOWN);

    const [url] = store.urls();
    const stored = await store.match(url ?? '');

    expect(new URL(url ?? '').pathname.split('/')).toHaveLength(2);
    expect(new URL(url ?? '').search).toBe('');
    expect(stored?.headers.get('cache-control')).toBe('public, max-age=86400');
  });
});
