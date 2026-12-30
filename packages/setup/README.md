# @axgrade/setup

Installs an AxGrade edge host in a site's repository. It has three parts, and none of them runs the site's code to decide or sees the edge key:

| Part                                         | What it does                                                                                      | Reaches                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `planSetup` (`@axgrade/setup`)               | the repository's files in; the changes out, or the reason to change nothing and the steps by hand | nothing: no process, disk or network          |
| `updateLockfile` (`@axgrade/setup/lockfile`) | the same files and the plan in; the new lockfile out, or a refusal                                | processes, a temporary directory, the network |
| `npx @axgrade/setup` ([below](#the-command)) | shows the difference, asks, writes and runs your own package manager                              | your repository and your package manager      |

- Entry criterion: a Next.js app (`@axgrade/edge-next`), or a static site or SPA on Vercel (`@axgrade/edge-vercel`).
- Out of scope: Express, Fastify and Koa (where the middleware goes relative to the login decides whether a closed page leaks).

## Use

```ts
import { listNeededFiles, PlanKind, planSetup } from '@axgrade/setup';

const paths = listNeededFiles(tree); // every path of the repository in, the few to read out
const outcome = planSetup({
  files,
  siteRoot: 'apps/shop',
  hosts: ['shop.example'],
});

if (outcome.kind === PlanKind.Refused) {
  // outcome.reason, outcome.manualSteps, outcome.candidates
} else {
  // outcome.files, outcome.dependencies, outcome.variables, outcome.warnings
}
```

`files` are `{ path, content }` with `/` paths from the repository root. Pass every file `listNeededFiles` names: a missing one reads as a file the repository does not have. `tsconfig.json`, `index.html` and one file of each `app` or `pages` directory only prove that they exist. `siteRoot` is needed only when the repository holds more than one site. `hosts` are the site's verified domains; on Next.js they are written into the code, and a host left out is not served.

On Vercel, pass `installation` (the public id of the installation) and `domainProof` (the text that proves the domain) to install [without a key](../next/README.md#without-a-key). The plan writes them into the code next to `hosts`, and `outcome.variables` is empty. With `domainProof` alone the key is still asked for, and so it is when the repository already has an installed file without that `installation`, since an installed file is left as it is. Without the two the plan is the same as before. The command does not take them.

A plan holds the whole new content of each file, the dependencies it added to `package.json`, the variables to set in the hosting platform, and `warnings`: stable codes of `PlanWarning` for what the owner should know before accepting, with an English text for each in `WARNING_MESSAGES`. On a repository that is already installed `files` and `warnings` are empty: an installed file is left as it is, even when its hosts or matcher differ. The lockfile is not in the plan; `updateLockfile` makes it.

## The command

```sh
npx @axgrade/setup shop.example www.shop.example --site apps/shop
```

The names are the site's verified domains. `--site` is the site's directory from the repository root; without it the command uses the directory you are in, or finds the site from the root.

It shows the difference and the install command, and writes only after you type `y`; without a terminal the answer is no. Then it runs `npm install`, `pnpm install` or `yarn install` with your own version and settings, so private registries work here. It refuses outside a git repository, and when a file it would touch, the lockfile included, has changes that are not committed. It never reads, prints or writes the key: it names the variable and where to set it.

## The lockfile

```ts
import {
  LockfileKind,
  listLockfileFiles,
  updateLockfile,
} from '@axgrade/setup/lockfile';

const paths = [...listNeededFiles(tree), ...listLockfileFiles(tree)];
const lockfile = await updateLockfile({ files, plan });

if (lockfile.kind === LockfileKind.Updated) {
  // lockfile.file: { path, content, change }, to commit with plan.files
}
```

It copies only the `package.json` files of the workspace, the lockfile and a short list of settings that change what a lockfile holds into a new temporary directory, runs one package manager there in lockfile-only mode, and deletes the directory. It then compares both lockfiles: the only difference it accepts is our packages, what they depend on, and their lines in the site's own dependencies.

| Manager      | Lockfile format | Release that runs                                                                                        |
| ------------ | --------------- | -------------------------------------------------------------------------------------------------------- |
| npm          | 2, 3            | 11.21.3                                                                                                  |
| pnpm         | 9.0             | 10.34.10, 9.15.9 or 12.31.0: the declared major first, then the others while the difference is not clean |
| pnpm         | 6.0             | 8.15.9                                                                                                   |
| Yarn classic | 1               | 1.22.22                                                                                                  |
| Yarn         | 6, 8, 9, 10     | 3.8.7, 4.13.0 or 4.0.2, 4.14.1, 4.19.0                                                                   |

`LockfileKind.Unchanged` means that the plan adds no dependency. A refusal carries a stable code of `LockfileRefusalReason`, with an English text in `LOCKFILE_REFUSAL_MESSAGES`:

| Code                            | When                                                                                                                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lockfile_missing`              | no lockfile next to the site or above it; there is nothing to keep in step, so the plan can go alone                                                                                                                                                                            |
| `manager_unclear`               | Bun or another manager, two lockfiles in one directory, or a `packageManager` field that names another manager                                                                                                                                                                  |
| `lockfile_version_unsupported`  | a format outside the table, or a lockfile that cannot be read                                                                                                                                                                                                                   |
| `package_json_invalid`          | a `package.json` of the workspace is not valid JSON                                                                                                                                                                                                                             |
| `private_registry`              | a registry other than npm's or Yarn's public one, or a registry credential, in the settings or in the lockfile                                                                                                                                                                  |
| `dependency_source_unsupported` | a dependency from git, a URL, a patch, or a `file:` or `link:` folder, also when a locked package asks for it; or a form that the manager does not write in its lockfile, or that is not a key with a plain value in `catalog`, `catalogs`, `overrides` and `packageExtensions` |
| `settings_unsupported`          | `.pnpmfile`, `configDependencies`, `patchedDependencies`, a Yarn plugin of a third party, or settings that cannot be read                                                                                                                                                       |
| `release_too_recent`            | the site's waiting period for new releases has not passed; retry later                                                                                                                                                                                                          |
| `other_dependency_changed`      | the new lockfile would change anything else, such as a lockfile that was already out of step                                                                                                                                                                                    |
| `manager_failed`, `timed_out`   | the manager ended with an error, or the whole step passed 5 minutes                                                                                                                                                                                                             |

### Checking a lockfile made elsewhere

```ts
import { checkLockfile } from '@axgrade/setup/lockfile';

const checked = checkLockfile({ files, plan, lockfile: received.file.content });
```

When `updateLockfile` runs in another process, `checkLockfile` repeats its comparison on what came back: pure, without a process, disk or network, and with the same code. `files` and `plan` are the ones the other process got; `lockfile` is the whole text of the new lockfile. It returns the same `LockfileOutcome`: write `checked.file` when the kind is `Updated`, whose path comes from your files and not from the other process. A lockfile that does not pass is `other_dependency_changed`.

It proves that only our packages and what they depend on were added, from the public registries. It does not prove that a version, its tarball's address inside a registry or its `integrity` is what the registry publishes, because that needs the network.

### Running it in a worker

- **Installed**: Linux or macOS, Node.js 22.9 or later (or 20.17 or later in 20), and `npm` in the `PATH`. Nothing else: the exact release of the manager is downloaded for each run, without install scripts.
- **Network, required**: the worker must limit the outbound network of this process to `registry.npmjs.org` (every manager) and `registry.yarnpkg.com` (both Yarns). Do not run it on a stranger's repository without that limit: the check of the text is the first barrier and the network is the second, and a package manager reads more forms of an address than any check of the text can promise to know.
- **Proxy, optional**: when the only way out is a proxy, pass it: `updateLockfile({ files, plan, proxy: 'http://user:password@proxy.example:3128' })`. npm, which downloads the manager, and the manager itself both use it. Only this value counts: a proxy in the environment or in the repository's settings is ignored. Anything but an `http` or `https` URL throws a `TypeError`, not a refusal. The address, which may hold a credential, is never in an error, a refusal, a lockfile or an argument of a process; it is in the environment of the manager's process. Yarn 3.8.7 and 4.0.2 do not decode a credential, so use one that needs no percent-encoding.
- **Disk**: a directory `axgrade-lockfile-*` in the system's temporary directory, with its own home and caches. Classic Yarn has no lockfile-only mode and Yarn 3 fills in checksums, so both can download every dependency of the site.
- **Environment**: the manager gets `PATH` and fixed settings only. No other variable of the worker reaches it, so a proxy has to be passed as above.
- **Not limited here**: memory and processor time. An error that is not about the repository, such as `npm` missing, is thrown.

## What it accepts

| Question            | Accepted                                                                                                                                                                                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js version     | a range inside `^13.5.9 \|\| ^14.2.25 \|\| >=15.2.3 <17`. A new file is `proxy` when the range is all 16, `middleware` otherwise                                                                                                                                                                                                                              |
| Place and language  | next to `app` or `pages`, at the root or in `src`; `.ts` with a `tsconfig.json`, `.js` without                                                                                                                                                                                                                                                                |
| Existing middleware | one ES module export (default or named) that is a function in that file, or the result of a call such as `withAuth(...)` ([below](#a-middleware-built-by-a-call)). It is wrapped, never replaced, and the rest of the file keeps its bytes                                                                                                                    |
| Matcher             | none, `/:path*`, `/(.*)`, or `/((?!…).*)` that skips only what the recommended matcher also skips (`_next`, `api/`, `favicon.ico`), files by extension while `md`, `txt`, `json` and `xml` still pass, as in the Clerk docs, or `api` without a slash, as in the Next.js docs: it also skips pages such as `/api-docs`, so the plan warns `api_pages_skipped` |
| Static site         | Vite with an `index.html`, Create React App, Gatsby, Docusaurus, Eleventy, Vue CLI, or an `index.html` with a `vercel.json`; `"type": "module"`; a `vercel.json` or a `@vercel/` package as proof of Vercel; no middleware file of its own                                                                                                                    |

Everything else is refused with a stable code of `RefusalReason`; `REFUSAL_MESSAGES` holds an English text for each.

### A middleware built by a call

`export default clerkMiddleware()`, `withAuth({ … })` or `createMiddleware(routing)` is wrapped as it is, whatever the library, and the plan warns `library_middleware`.

The library's middleware still runs first on every request, and `@axgrade/edge-next` returns its redirect, its 401 or its rewrite to another page unchanged, for the page and for its `.md` twin. The plan does not read what the library does, so check a closed page after the installation.

## Known limits

- `updateLockfile` does not know which pnpm a site runs when `package.json` does not declare it. pnpm 11 and later also check the waiting period when they install, so such a site can refuse a release of ours in its first day.
- `updateLockfile` was tried with a proxy reached over `http`; one reached over `https` is accepted but not yet proven.
- With classic Yarn every `package.json` under the lockfile is read, because its lockfile does not name the packages of the workspace.

- An extension filter without `$`, as in the Clerk docs, also skips a page with that text after any dot, such as `/blog/node.js-tips`; it has no version for agents.
- Next.js settings are read in the config file only: `output`, `basePath` or `pageExtensions` set by an imported file or a plugin are not seen.
- Wrapping a named export removes that export, because Next.js would run it instead of the wrapped one. A test that imports it needs the change too.
- A middleware typed with a request type of its own can fail the type check once wrapped; the pull request's build shows it.
- On a static site with a `tsconfig.json` that includes the project root, `middleware.ts` needs `@types/node` for `process`.
- Not yet proven on a real deployment: the wide matcher on Vercel for a static site.
