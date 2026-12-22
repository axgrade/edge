// Constraint: pages the fixture origin serves as a whole document with a <head>, for the head link cases.
export enum HeadDocument {
  Listed = '/docs/document',
  Unlisted = '/docs/unlisted-document',
  Tagged = '/docs/tagged-document',
  NoTransform = '/docs/no-transform-document',
  // Constraint: outside every approved path, as a login, account or checkout page is.
  Outside = '/checkout/document',
  ScriptTagged = '/docs/script-tagged-document',
  TwoHeads = '/docs/two-heads-document',
}

// Constraint: the <link> tags a rewriting host writes before </head>, and the origin's own for HeadDocument.Tagged.
export enum HeadTag {
  SiteLinks = '<link rel="describedby" type="text/plain; charset=utf-8" href="/llms.txt"><link rel="mcp" type="application/json; charset=utf-8" href="/.well-known/mcp/server-card.json">',
  McpServerCard = '<link rel="mcp" type="application/json; charset=utf-8" href="/.well-known/mcp/server-card.json">',
  OriginTags = '<link rel="alternate" type="text/markdown" href="/docs/tagged-document.md"><link rel="describedby" href="/llms.txt">',
  SecondHead = '</head><head>',
  // Constraint: RFC 9111 §5.2.2.6 — the origin forbids any change to its body.
  NoTransform = 'no-transform',
}
