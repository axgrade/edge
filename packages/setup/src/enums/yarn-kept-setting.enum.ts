// Constraint: only settings that change what a lockfile holds are copied; any other is left out, and a difference it causes is refused by the comparison.
export enum YarnKeptSetting {
  Catalog = 'catalog',
  Catalogs = 'catalogs',
  CompressionLevel = 'compressionLevel',
  DefaultProtocol = 'defaultProtocol',
  DefaultSemverRangePrefix = 'defaultSemverRangePrefix',
  NodeLinker = 'nodeLinker',
  NpmMinimalAgeGate = 'npmMinimalAgeGate',
  NpmPreapprovedPackages = 'npmPreapprovedPackages',
  PackageExtensions = 'packageExtensions',
  SupportedArchitectures = 'supportedArchitectures',
}
