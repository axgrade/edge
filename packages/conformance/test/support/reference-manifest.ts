import { CONTRACT_VERSION } from '../../src/contract.js';
import { type EdgeManifest } from '../../src/defaults.js';

export function parseManifest(text: string): EdgeManifest | undefined {
  try {
    const manifest: unknown = JSON.parse(text);

    return isManifest(manifest) ? manifest : undefined;
  } catch {
    return undefined;
  }
}

function isManifest(candidate: unknown): candidate is EdgeManifest {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    'contractVersion' in candidate &&
    candidate.contractVersion === CONTRACT_VERSION &&
    'approvedPrefixes' in candidate &&
    Array.isArray(candidate.approvedPrefixes)
  );
}
