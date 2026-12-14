import { setTimeout as delay } from 'node:timers/promises';
import { MANIFEST_EXPIRY_WAIT_MS } from './defaults.js';

export function waitForManifestExpiry(): Promise<void> {
  return delay(MANIFEST_EXPIRY_WAIT_MS);
}
