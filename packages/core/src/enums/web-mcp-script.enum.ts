// Constraint: the backend writes the WebMCP script; the edge serves it unchanged, with this type only.
export enum WebMcpScript {
  ContentType = 'text/javascript; charset=utf-8',
  // Constraint: the same for every visitor; a browser reuses it between pages, then revalidates it by ETag.
  CacheControl = 'public, max-age=300',
}
