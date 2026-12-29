# @axgrade/setup

Plans the installation of an AxGrade edge host in a site's repository: it receives the repository's files and answers with the changes, or with the reason to change nothing and the steps to do it by hand. It never reaches the network or the disk, never runs the site's code and never sees the edge key.

- Entry criterion: a Next.js app (`@axgrade/edge-next`), or a static site or SPA on Vercel (`@axgrade/edge-vercel`).
- Out of scope: Express, Fastify and Koa (where the middleware goes relative to the login decides whether a closed page leaks), lockfiles, and writing the changes; the caller does that.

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

A plan holds the whole new content of each file, the dependencies it added to `package.json`, the variables to set in the hosting platform, and `warnings`: stable codes of `PlanWarning` for what the owner should know before accepting, with an English text for each in `WARNING_MESSAGES`. On a repository that is already installed `files` and `warnings` are empty: an installed file is left as it is, even when its hosts or matcher differ. The lockfile is not in the plan, so update it before a frozen install.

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

- An extension filter without `$`, as in the Clerk docs, also skips a page with that text after any dot, such as `/blog/node.js-tips`; it has no version for agents.
- Next.js settings are read in the config file only: `output`, `basePath` or `pageExtensions` set by an imported file or a plugin are not seen.
- Wrapping a named export removes that export, because Next.js would run it instead of the wrapped one. A test that imports it needs the change too.
- A middleware typed with a request type of its own can fail the type check once wrapped; the pull request's build shows it.
- On a static site with a `tsconfig.json` that includes the project root, `middleware.ts` needs `@types/node` for `process`.
- Not yet proven on a real deployment: the wide matcher on Vercel for a static site.
