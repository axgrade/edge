export enum ConformanceProfile {
  Default = 'default',
  // Constraint: a middleware runs before the route and cannot see its headers; Next.js sets a
  // middleware Link over the origin's configured Link instead of appending to it.
  Middleware = 'middleware',
  // Constraint: a middleware whose platform keeps the origin's own Link over the middleware's (Vercel, as
  // modelled from vercel dev); the alternate is lost on such a page. A real deployment decides (AXG-599).
  MiddlewareOriginLink = 'middleware-origin-link',
}
