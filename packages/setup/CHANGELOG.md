# @axgrade/setup

## 0.2.0

### Minor Changes

- plan an installation without a key
  
  planSetup accepts installation and domainProof, writes them into the middleware and then asks for
  no variable. A repository whose installed file was written for a key still needs the key, because
  an installed file is left as it is. Without these two values the plan is the same as before.

## 0.1.0

### Minor Changes

- generate the lockfile that goes with the plan
  
  `@axgrade/setup/lockfile` runs a pinned release of npm, pnpm or Yarn in a
  temporary directory, without install scripts, hooks, plugins or the site's
  settings that run code. It accepts the new lockfile only when the difference
  is our packages and what they depend on, and answers with a stable refusal
  code otherwise. `planSetup` stays free of processes, disk and network.
- check a lockfile that another process made
  
  `checkLockfile`, in `@axgrade/setup/lockfile`, takes the repository's files, the plan and
  the new lockfile, and answers whether the lockfile only adds our packages. It is the
  comparison `updateLockfile` already makes, now also available where no process, disk or
  network may be used. Both now also refuse a new entry that comes from an address outside
  the public registries of npm and Yarn.
- add the command that installs a host after you confirm
  
  `npx @axgrade/setup <host>` shows the difference, asks, writes the files and
  runs the site's own package manager. It refuses when a file it would touch has
  changes that are not committed, and names the missing variables without ever
  reading the key.
- publish the installer of an edge host
  
  `npx @axgrade/setup shop.example` shows what it would change in your repository, asks, and only then writes the files and runs your own package manager. It works on Next.js apps and on static sites or SPAs hosted on Vercel. It refuses, with a reason and the steps by hand, when it cannot make the change safely. It never reads or writes your edge key.
- reach the registries through a proxy you name
  
  `updateLockfile` accepts an optional `proxy`, an `http` or `https` URL that npm, pnpm and
  both Yarns then use, for a server whose only way out is a proxy. A proxy in the
  environment or in the repository's settings is still ignored. The URL may hold a
  credential: it is never in an error, a refusal or the lockfile. Yarn 3.8.7 and 4.0.2 need
  a credential without percent-encoded characters.
- plan the sites with the matchers and libraries most people use
  
  The plan now accepts the matcher of the Next.js docs, which skips every
  path that starts with /api, and the file filter of the Clerk docs. It
  also wraps a middleware built by a call, such as clerkMiddleware(...),
  withAuth(...) or createMiddleware(...), whatever the library.
  
  A plan carries warnings, stable codes for what the owner should know
  before accepting: api_pages_skipped and library_middleware.

### Patch Changes

- read a lockfile line with many spaces without slowing down
  
  A lockfile line with tens of thousands of spaces took seconds to read. It now takes the same time as any other line.
- refuse a dependency source written in a disguised form
  
  The parsers of npm, pnpm and Yarn accept quoted keys, escapes, blocks, anchors
  and maps over several lines, so an address could reach the package manager
  unseen. A lockfile is now read only in the lines its manager writes, and
  `catalog`, `catalogs`, `overrides` and `packageExtensions` only as a key with a
  plain value. An address that a locked package asks for is refused too. The
  documentation now requires an outbound network limited to the two registries.
