---
'@axgrade/edge-core': minor
---

Align the core with the AxGrade gateway contract.

- **Authentication:** a single edge key (`key`) replaces the credential, and `gatewayUrl` is optional with the default `https://edge.axgrade.info`.
- **Routes:** the core calls the `/v1/edge/*` routes. A `304` on the manifest keeps the current one.
- **Telemetry:** visits are sent in the backend's `agent.visit` shape with normalised path templates, and a failed batch is retried once.
- **Step-aside:** when the quota is exhausted, markdown requests go to the origin until the quota renews.
- **Discovery and UCP files:** served from the manifest's `files`, and the origin's own file wins.
- **Probe:** a probe `401` never revokes.
- **Cold start:** with no manifest yet, a request waits at most 300 ms for the first one.
- **Fix:** a re-wrapped origin body is no longer cancelled by garbage collection.
