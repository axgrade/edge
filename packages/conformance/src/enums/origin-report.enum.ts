// Constraint: PUT /v1/edge/discovery-origin — the adapter reports, with the edge key, which discovery files it serves.
export enum DiscoveryReport {
  Route = '/v1/edge/discovery-origin',
  Served = 'served',
  OriginOwned = 'origin_owned',
  HostField = 'host',
}
