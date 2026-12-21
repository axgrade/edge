// Constraint: PUT /v1/edge/mcp-origin — whether the edge answers /mcp on the site, or the site owns its own /mcp.
export enum McpOriginStatus {
  Served = 'served',
  OriginOwned = 'origin_owned',
}
