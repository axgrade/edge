import { CACHE_KEY_ORIGIN } from './contract.js';

export function cacheUrlOf(key: string): string {
  return `${CACHE_KEY_ORIGIN}${encodeURIComponent(key)}`;
}
