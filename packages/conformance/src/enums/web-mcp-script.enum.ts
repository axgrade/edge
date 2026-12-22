// Constraint: the WebMCP contract between backend and edge: one path, one type, one external deferred tag.
export enum WebMcpScript {
  ManifestField = 'webMcp',
  PathField = 'scriptPath',
  Path = '/.well-known/axgrade/webmcp.js',
  ForeignPath = 'https://evil.example/webmcp.js',
  ContentType = 'text/javascript; charset=utf-8',
  CacheControl = 'public, max-age=300',
  FileName = 'webmcp.js',
  Body = 'navigator.modelContext?.registerTool({ name: "conformance" });\n',
  Tag = '<script src="/.well-known/axgrade/webmcp.js" defer></script>',
}
