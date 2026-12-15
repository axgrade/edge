---
'@axgrade/edge-core': minor
---

Markdown responses carry a strong `ETag` per content generation, and a `GET` or `HEAD` whose `If-None-Match` matches it gets `304` with no body. A new generation changes the ETag.
