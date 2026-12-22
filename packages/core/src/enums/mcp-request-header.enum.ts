// Constraint: the only request headers relayed to the MCP server: never a cookie or a hop-by-hop header.
export enum McpRequestHeader {
  Accept = 'accept',
  ContentType = 'content-type',
  LastEventId = 'last-event-id',
  ProtocolVersion = 'mcp-protocol-version',
  SessionId = 'mcp-session-id',
  UserAgent = 'user-agent',
}
