import { describe, expect, it } from 'vitest';
import {
  EDGE_MANIFEST_CONTRACT,
  isSupportedContractVersion,
} from '../src/index.js';

describe('isSupportedContractVersion', () => {
  it('accepts the supported major', () => {
    expect(isSupportedContractVersion(EDGE_MANIFEST_CONTRACT)).toBe(true);
  });

  it.each(['edge-manifest/2', 'edge-manifest/10', 'edge-manifest/', ''])(
    'rejects %j so the adapter passes everything through',
    (contractVersion) => {
      expect(isSupportedContractVersion(contractVersion)).toBe(false);
    },
  );

  it('rejects a version with a minor part it does not define', () => {
    expect(isSupportedContractVersion('edge-manifest/1.1')).toBe(false);
  });
});
