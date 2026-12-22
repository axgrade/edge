export enum ConformanceProfile {
  Default = 'default',
  // Constraint: a middleware runs before the route and cannot see its headers; Next.js sets a
  // middleware Link over the origin's configured Link instead of appending to it.
  Middleware = 'middleware',
  // Constraint: a middleware whose platform keeps the origin's own Link over the middleware's (Vercel, as
  // modelled from vercel dev); the alternate is lost on such a page. A real deployment decides (AXG-599).
  MiddlewareOriginLink = 'middleware-origin-link',
  // Constraint: a runtime that holds a worker per open request (the PHP plugin) offers no MCP event stream; MCP
  // Streamable HTTP lets it answer GET /mcp with 405 and an Allow header. The plugin has no WebMCP either: it drops the
  // script and keeps the rest of the manifest. Every other case is the default profile.
  NoEventStream = 'no-event-stream',
  // Constraint: a host that rewrites the origin's html as it streams (the Cloudflare Worker on workerd) adds the
  // <head> links of a listed page; every other host leaves the body byte for byte. Every other case is the default.
  HtmlRewriter = 'html-rewriter',
}
