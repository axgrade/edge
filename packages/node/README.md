# @axgrade/edge-node (planned)

Node middleware host of `@axgrade/edge-core` for Express 4/5, Fastify 4/5 and Koa 2. Runtime id `node`.

- Entry criterion: Node >= 20 serving every path of the host (ADR-287, runtime #2).
- Frameworks are peer dependencies; the host translates their request and response to the Fetch API and back.
- Tracked in AXG-592.

Create it with `pnpm new:package node "<description>" --node` (keeps this README).
