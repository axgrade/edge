// Constraint: MCP Streamable HTTP — POST sends messages, GET opens the event stream, DELETE ends the session.
export enum McpMethod {
  Get = 'GET',
  Post = 'POST',
  Delete = 'DELETE',
}
