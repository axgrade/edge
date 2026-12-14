export enum PassThroughReason {
  ProbeRefused = 'probe-refused',
  NoManifest = 'manifest-unavailable',
  NotApproved = 'path-not-approved',
  NoRepresentation = 'representation-unavailable',
  QuotaExhausted = 'quota-exhausted',
  Unexpected = 'unexpected-error',
}
