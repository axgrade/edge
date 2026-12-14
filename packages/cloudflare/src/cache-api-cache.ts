import { type RepresentationCache } from '@axgrade/edge-core';
import { cacheUrlOf } from './cache-url.js';
import { HEADER } from './contract.js';
import { DEFAULTS } from './defaults.js';

export interface EdgeCache {
  match(url: string): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
}

export class CacheApiRepresentationCache implements RepresentationCache {
  constructor(private readonly cache: EdgeCache) {}

  async get(key: string): Promise<string | undefined> {
    const stored = await this.cache.match(cacheUrlOf(key));

    return stored?.text();
  }

  put(key: string, markdown: string): Promise<void> {
    return this.cache.put(
      cacheUrlOf(key),
      new Response(markdown, {
        headers: { [HEADER.cacheControl]: DEFAULTS.representationCacheControl },
      }),
    );
  }
}
