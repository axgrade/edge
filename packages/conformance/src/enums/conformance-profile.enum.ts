export enum ConformanceProfile {
  Default = 'default',
  // Constraint: a middleware runs before the route and cannot see its headers; Next.js sets a
  // middleware Link over the origin's configured Link instead of appending to it.
  Middleware = 'middleware',
}
