// Constraint: ADR-287 §2 — an unknown major contract version means pass everything through.
export const SUPPORTED_CONTRACT_MAJOR = 1;

const CONTRACT_VERSION = /^edge-manifest\/(?<major>\d+)$/;

export const EDGE_MANIFEST_CONTRACT = `edge-manifest/${String(SUPPORTED_CONTRACT_MAJOR)}`;

export function isSupportedContractVersion(contractVersion: string): boolean {
  const major = CONTRACT_VERSION.exec(contractVersion)?.groups?.['major'];

  return major === String(SUPPORTED_CONTRACT_MAJOR);
}
