import { CONTRACT_VERSION } from '../../src/contract.js';
import { type EdgeManifest } from '../../src/gateway-types.js';
import { manifestOf, receiptOf } from '../../src/wire-shapes.js';

export function parseManifest(body: string): EdgeManifest | undefined {
  // Constraint: an invalid manifest or an unknown contract passes everything through.
  try {
    const manifest = manifestOf({ body });

    return manifest.contractVersion === CONTRACT_VERSION ? manifest : undefined;
  } catch {
    return undefined;
  }
}

export function isQuotaExhausted(body: string): boolean {
  try {
    return receiptOf({ body }).quotaExhausted;
  } catch {
    return false;
  }
}
