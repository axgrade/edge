# Security policy

## Reporting a vulnerability

Please do not open a public issue. Report it privately through [GitHub security advisories](https://github.com/axgrade/edge/security/advisories/new). Include the affected package and version, the runtime, and steps to reproduce.

We acknowledge reports within 3 business days and keep you informed until a fix is released. A fix to a safety issue is released as a new version, and the AxGrade gateway can disable representation for vulnerable versions while sites upgrade.

## Scope

In scope: anything in this repository that could break a customer site, serve one tenant's content to another, forward visitor data (cookies, credentials, IP address, User-Agent) to AxGrade, bypass the origin's protections, or run attacker-controlled content on a customer's origin.

The AxGrade service itself (gateway, dashboard) is out of scope here; report it the same way and we will route it.

## Supported versions

The latest minor release of each package. The gateway reports below-minimum versions in the dashboard and stops serving representations to them.

## How releases are protected

- npm packages are published only from CI with [npm provenance](https://docs.npmjs.com/generating-provenance-statements): `npm audit signatures` proves a version was built from this repository.
- Each artifact reports `<runtime>/<semver>+<sha256>` to the gateway; GitHub releases list the SHA-256 of every bundle and zip.
- Dependencies must be public for 3 days before they can be installed, no dependency runs install scripts, and pull requests are checked by CodeQL, dependency review and the OpenSSF Scorecard.
