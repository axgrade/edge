// Constraint: PUT /v1/edge/mcp-origin and /v1/edge/discovery-origin — whether the edge serves a path on the site,
// or the site owns it.
export enum OriginStatus {
  Served = 'served',
  OriginOwned = 'origin_owned',
}

// Constraint: each report replaces the installation's previous one.
export enum OriginReportMethod {
  Put = 'PUT',
}

export enum OriginReportRoute {
  Mcp = '/v1/edge/mcp-origin',
  Discovery = '/v1/edge/discovery-origin',
}
