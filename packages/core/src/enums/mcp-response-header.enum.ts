// Constraint: the only response headers relayed from the MCP server: never a Set-Cookie on the customer domain.
export enum McpResponseHeader {
  Allow = 'allow',
  CacheControl = 'cache-control',
  ContentType = 'content-type',
  ProtocolVersion = 'mcp-protocol-version',
  SessionId = 'mcp-session-id',
  WwwAuthenticate = 'www-authenticate',
}
