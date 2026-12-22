export enum PassThroughReason {
  ProbeRefused = 'probe-refused',
  NoManifest = 'manifest-unavailable',
  NotApproved = 'path-not-approved',
  NoRepresentation = 'representation-unavailable',
  OutdatedManifest = 'manifest-outdated',
  QuotaExhausted = 'quota-exhausted',
  NoMcp = 'mcp-unavailable',
  Unexpected = 'unexpected-error',
}
