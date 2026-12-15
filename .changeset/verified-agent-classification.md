---
'@axgrade/edge-core': minor
'@axgrade/edge-conformance': patch
---

Classify agents as verified, declared or human by Web Bot Auth signature.

- **Web Bot Auth:** a request signed with HTTP Message Signatures (RFC 9421, Ed25519, `draft-ietf-webbotauth-httpsig-protocol-01`) by a key in the operator directory named by the manifest is counted with confidence `verified`, its operator and its agent. The signature must be fresh and cover `@authority` and `Signature-Agent`.
- **Fallback:** a missing, failing or malformed directory keeps the declared classification. Classification never blocks a request, and `agent_browser` is never opted in.
- **Conformance:** a signed visitor is answered like any other, and its signature headers never reach the gateway.
