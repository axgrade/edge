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
  DiscoveryFileError = 'discovery-file-error',
  UnsafeSitemap = 'unsafe-sitemap',
}
