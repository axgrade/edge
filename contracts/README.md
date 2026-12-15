# Contracts

`edge-manifest.pin.json` pins the manifest JSON Schema that the AxGrade backend publishes with its OpenAPI contracts. The schema file is copied here unchanged and its SHA-256 recorded in the pin, so any drift fails `pnpm check:contract` in CI.

The backend publishes the schema at `libs/contracts/src/schemas/edge-manifest.schema.json` (AxGrade AXG-223).

Update it only with `pnpm contract:pull <path-or-url>` (a human step). A new major `contractVersion` is a major release of every package.
