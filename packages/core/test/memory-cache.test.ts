import { describe, expect, it } from 'vitest';
import { MemoryRepresentationCache } from '../src/index.js';

describe('MemoryRepresentationCache', () => {
  it('evicts the least recently used entry when over its byte budget', async () => {
    const cache = new MemoryRepresentationCache(30);

    await cache.put('a', '0123456789');
    await cache.put('b', '0123456789');
    await cache.get('a');

    await cache.put('c', '0123456789');

    expect(await cache.get('a')).toBe('0123456789');
    expect(await cache.get('b')).toBeUndefined();
    expect(await cache.get('c')).toBe('0123456789');
  });

  it('never stores an entry larger than the whole budget', async () => {
    const cache = new MemoryRepresentationCache(4);

    await cache.put('a', 'too large');

    expect(await cache.get('a')).toBeUndefined();
  });

  it('counts bytes, not characters', async () => {
    const cache = new MemoryRepresentationCache(8);

    await cache.put('a', 'ééé');
    await cache.put('b', 'é');

    expect(await cache.get('a')).toBeUndefined();
    expect(await cache.get('b')).toBe('é');
  });
});
