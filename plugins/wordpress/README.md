# AxGrade Edge for WordPress (planned)

WordPress plugin implementing the edge contract in PHP. Runtime id `wordpress`.

- Entry criterion: WordPress >= 6.2, PHP >= 8.1 with `sodium` (ADR-287, runtime #4).
- License: GPL-2.0-or-later (wordpress.org requirement); the rest of the repository is Apache-2.0.
- Own toolchain (Composer, PHPCS with WordPress Coding Standards, PHPUnit), outside the pnpm workspace.
- Released to wordpress.org and as a GitHub release zip with its SHA-256; passes the conformance suite over HTTP.
- Tracked in AXG-594.
