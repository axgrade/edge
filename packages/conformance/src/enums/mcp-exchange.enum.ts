// Constraint: MCP Streamable HTTP (2025-06-18) on the customer origin, relayed only at exactly /mcp to the manifest's mcpUrl.
export enum McpExchange {
  Path = '/mcp',
  ExtraPath = '/mcp/extra',
  EventStream = 'text/event-stream',
  Request = '{"jsonrpc":"2.0","id":1,"method":"initialize"}',
  Event = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n',
  Session = 'conformance-session',
  ProtocolVersion = '2025-06-18',
  LastEventId = '7',
  Bearer = 'Bearer agent-token',
  VisitorCookie = 'session=visitor',
  UpstreamCookie = 'mcp=upstream',
  OriginAnswer = '{"origin":"own mcp"}',
  Allow = 'POST, DELETE',
  ParameterSeparator = ';',
  // Constraint: PUT /v1/edge/mcp-origin — the adapter reports who answers /mcp, with the edge key.
  ReportRoute = '/v1/edge/mcp-origin',
  Served = 'served',
  OriginOwned = 'origin_owned',
}

// Constraint: the MCP headers an adapter relays; a cookie never crosses.
export enum McpHeader {
  Allow = 'allow',
  Cookie = 'cookie',
  LastEventId = 'last-event-id',
  ProtocolVersion = 'mcp-protocol-version',
  SessionId = 'mcp-session-id',
}
