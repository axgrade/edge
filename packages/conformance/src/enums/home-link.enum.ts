// Constraint: RFC 8288 — the home links the discovery files the manifest serves, and varies by Accept.
export enum HomeLink {
  Alternate = '</index.md>; rel="alternate"; type="text/markdown"',
  Sitemap = '</sitemap.xml>; rel="sitemap"',
  VaryAccept = 'Accept',
}

// Constraint: the suite's manifest lists neither /openapi.json, /.well-known/api-catalog nor /.well-known/ard.json.
export enum UnservedHomeRelation {
  ServiceDesc = 'rel="service-desc"',
  ApiCatalog = 'rel="api-catalog"',
  Ard = 'rel="ard"',
}
