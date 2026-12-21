// Constraint: the relations a page's <head> uses to point agents at the site's agent version; see docs/architecture.md.
export enum HeadLinkRelation {
  // Constraint: HTML link types — the markdown twin of the page.
  Alternate = 'alternate',
  // Constraint: llms.txt v2 (llmstxt.org) — the llms.txt that describes the page.
  DescribedBy = 'describedby',
  // Constraint: proposed `mcp` relation for the MCP server card (SEP-1649); not IANA-registered yet.
  Mcp = 'mcp',
}
