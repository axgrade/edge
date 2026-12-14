# @axgrade/edge-conformance (planned, private)

The behaviour suite every adapter must pass: a fixture origin and a fake gateway that can be down, slow or return garbage. Every JS host runs it in CI; the WordPress plugin and rendered reverse-proxy configs run it over HTTP.

- Never published: it stays `private`.
- Tracked in AXG-589.

Create it with `pnpm new:package conformance "<description>" --node` (keeps this README).
