// Constraint: an assistant the manifest opts in by its class (assistant_user), fetching a page as a browser would.
export enum OptedInAgent {
  // Constraint: a built-in token every adapter classifies as assistant_user.
  UserAgent = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  // Constraint: a browser-based fetcher's Accept; it does not name text/markdown.
  Accept = 'text/html, application/xhtml+xml, */*;q=0.8',
  // Constraint: the markdown answered to a client whose Accept does not name text/markdown.
  ContentType = 'text/plain; charset=utf-8',
  Path = '/docs/opted-in',
}
