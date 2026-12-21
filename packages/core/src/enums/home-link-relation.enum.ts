// Constraint: RFC 8288 and the ARD and API catalog (RFC 9727) relation types the home advertises.
export enum HomeLinkRelation {
  Sitemap = 'sitemap',
  ServiceDesc = 'service-desc',
  ApiCatalog = 'api-catalog',
  Ard = 'ard',
}
