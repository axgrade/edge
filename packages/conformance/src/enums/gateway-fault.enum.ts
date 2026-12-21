export enum GatewayFault {
  Down = 'down',
  Slow = 'slow',
  Garbage = 'garbage',
  ServerError = 'server-error',
  Revoked = 'revoked',
  ManifestUnavailable = 'manifest-unavailable',
  ForeignTenant = 'foreign-tenant',
  ForeignGeneration = 'foreign-generation',
  ProbeRejected = 'probe-rejected',
  TelemetryError = 'telemetry-error',
  DiscoveryReportError = 'discovery-report-error',
  DiscoveryFileError = 'discovery-file-error',
  UnsafeSitemap = 'unsafe-sitemap',
  // Constraint: only the manifest answers late, by SLOW_MANIFEST_MS; every other route answers at once.
  SlowManifest = 'slow-manifest',
}
