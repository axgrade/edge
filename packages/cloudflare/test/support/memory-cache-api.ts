import { type EdgeCache } from '../../src/cache-api-cache.js';

export class MemoryCacheApi implements EdgeCache {
  private readonly entries = new Map<string, Response>();

  match(url: string): Promise<Response | undefined> {
    return Promise.resolve(this.entries.get(url)?.clone());
  }

  put(url: string, response: Response): Promise<void> {
    this.entries.set(url, response);

    return Promise.resolve();
  }

  storedEntries(): Response[] {
    return [...this.entries.values()].map((stored) => stored.clone());
  }

  urls(): string[] {
    return [...this.entries.keys()];
  }
}
